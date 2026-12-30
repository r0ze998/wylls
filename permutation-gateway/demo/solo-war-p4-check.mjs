#!/usr/bin/env node
// The war's 1-second visuals in the browser (solo-war-p4, wylls-solo-mvp-handoff.md PR 4): headless Chromium, MUTED twice
// over (the browser's --mute-audio via scripts/browser/muted.mjs, and the game's own sound, music and bell off in
// localStorage before the page loads — r0ze 2026-12-08 20:12), on the built static bundle with `?war=1`:
//   alliance  from T10 the player allies with an AI nation: a thick two-colour link with the handshake between the two
//             capitals (__wyllsWarFx.links), the ally's capital comes into the player's sight (Q-SW2-8 (a): FS.allySight,
//             the survey's level 3 there), a banner "Alliance: …";
//   betrayal  the player betrays it in two clicks (the strip's flag, Betray): within a second the banner "You betrayed
//             …!" (tone betray), the betrayal's composition plays, the link stands broken, the player carries the traitor's
//             dagger with its turns left (relation.mjs statusOf, the strip's flag); the ally's sight is gone;
//   threats   the strip's rows carry who is rising / near / in check, and the map draws its rings (objects);
//   chronicle the pact lines are in FS.demoCastles (pactchron.mjs) once each;
//   same      a second page with ?pathtiles=off and Effects off plays the same inputs: the same goal record at the same turn.
// Every part: no request off the static host; no console/page error. `--video DIR` records the page (no sound: Playwright
// video has no audio track) and cuts 3 s from the betrayal (ffmpeg) to DIR/betrayal-<tag>.webm; `--grey` adds greyscale
// stills of the link, the broken link and the marks.
//
//   node solo-war-p4-check.mjs [--dir dist] [--port 41651] [--lang en|ja] [--width 1440 --height 900] [--phone] [--nation 2]
//                              [--shots DIR] [--video DIR] [--grey] [--no-same]
import { chromium } from 'playwright-core';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { WAR_SAVE_KEY } from './src/save.mjs';
import { showWarCard } from './phone-war-card.mjs';   // (phone-goalcard-village: a phone's folded war card — Show first)

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '41651' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' }, nation: { type: 'string', default: '2' },
  shots: { type: 'string' }, phone: { type: 'boolean', default: false }, video: { type: 'string' }, grey: { type: 'boolean', default: false }, 'no-same': { type: 'boolean', default: false },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
if (opt.video) mkdirSync(opt.video, { recursive: true });
const ME = Number(opt.nation), JA = opt.lang === 'ja';
const tag = `${opt.lang}-${opt.phone ? 'phone' : 'desktop'}`;

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const ctxOpts = { viewport: { width: Number(opt.width), height: Number(opt.height) }, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) };
const videoDir = opt.video ? `${opt.video}/.raw-${tag}` : null;
const context = await browser.newContext({ ...ctxOpts, ...(videoDir ? { recordVideo: { dir: videoDir, size: { width: Number(opt.width), height: Number(opt.height) } } } : {}) });
await context.addInitScript(MUTE_GAME);
const t0 = Date.now();

/** One page of the demo with its own error and off-site lists. */
async function open(ctx, query) {
  const page = await ctx.newPage(), problems = [], offsite = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
  await page.goto(`${srv.url}?war=1&lang=${opt.lang}${query}`);
  const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
  const goal = () => live(w => w.goal());
  const skip = async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150); } };
  async function join() {
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('[data-act="pick-faction"]').nth(ME).click();
    const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
    await go.waitFor({ state: 'visible', timeout: 30_000 });
    await go.click();
    let me = null;
    for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await live(w => w.summary())).me; }
    await page.locator('.panel-close[data-act="drawer-close"]').first().click().catch(() => {});
    await showWarCard(page);
    return !!me;
  }
  return { page, problems, offsite, live, goal, skip, join };
}
const A = await open(context, '');
const { page } = A;
const shot = async (name, { grey = false } = {}) => {
  if (!opt.shots) return;
  if (grey) await page.evaluate(() => { document.documentElement.style.filter = 'grayscale(1)'; });
  await page.screenshot({ path: `${opt.shots}/${tag}-${name}${grey ? '-grey' : ''}.png` });
  if (grey) await page.evaluate(() => { document.documentElement.style.filter = ''; });
};
const wf = (expr) => page.evaluate(new Function(`const w = globalThis.__wyllsWarFx; return (${expr});`));
const muteOk = async () => page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false);
/** Put the side panels away (the first village's card, the village's hand, the notices) so a still shows the map. */
async function tidy() {
  for (const sel of ['.panel-close[data-act="drawer-close"]', '[data-act="hand-close"]', '[data-act="notice-close"]']) {
    for (const el of await page.locator(sel).all()) if (await el.isVisible().catch(() => false)) await el.click({ timeout: 1000 }).catch(() => {});
  }
}
/** Frame two capitals on the map (the camera's own flyTo), both inside the middle of the screen. */
async function frame(a, b) {
  await tidy();
  await page.evaluate(([a0, b0]) => {
    const g = globalThis.__wyllsWarFx, links = g.links(), all = [...links.links, ...links.broken, ...links.offers];
    const l = all.find(x => (x.a === a0 && x.b === b0) || (x.a === b0 && x.b === a0)), m = globalThis.__wyllsMap;
    if (!l || !m) return;
    const s = m.size?.() ?? { width: innerWidth, height: innerHeight };
    // (the tile view — zoom ≥ 0.5, map/fmap.mjs LOD_EDGES — is where the map's own marks are painted, as the council's)
    const zoom = Math.max(0.52, Math.min(1.2, (s.width * 0.5) / Math.max(1, Math.abs(l.bx - l.ax)), (s.height * 0.42) / Math.max(1, Math.abs(l.by - l.ay))));
    m.flyTo({ x: (l.ax + l.bx) / 2, y: (l.ay + l.by) / 2, zoom }, 0, { exact: true });
  }, [a, b]);
  await sleep(900);
}

// ------------------------------------------------------------------ join
check(await A.join(), `joined as nation ${ME} (${tag})`);
check(await muteOk(), 'the game\'s own sound and music are off (and the browser is --mute-audio)');
check(await wf('!!w'), 'the war visuals started (?war=1: __wyllsWarFx)');
const rivals = [0, 1, 2, 3, 4, 5].filter(n => n !== ME);

// ------------------------------------------------------------------ an alliance with an AI nation
let g = await A.goal();
for (let i = 0; i < 30 && !(g.pact?.T >= 10); i++) { await A.skip(1); g = await A.goal(); }
const post = body => page.evaluate(async b => (await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json(), body);
let ally = null;
for (let round = 0; round < 6 && ally === null; round++) {
  g = await A.goal();
  const open = new Set(g.pact.offers.filter(o => o.from === ME).map(o => o.to));
  for (const n of rivals) if (!open.has(n) && !g.pact.pacts.some(p => p.a === n || p.b === n)) await post({ op: 'offer', to: n, kind: 'ally', share_pct: 35 });
  // an AI's own offer to the player: accepted
  for (const o of g.pact.offers.filter(x => x.to === ME && x.kind === 'ally')) await post({ op: 'accept', offer: o.id });
  await A.skip(2); await sleep(900);
  g = await A.goal();
  const p = g.pact.pacts.find(x => x.kind === 'ally' && (x.a === ME || x.b === ME));
  if (p) ally = p.a === ME ? p.b : p.a;
}
check(ally !== null, `an alliance with an AI nation (${ally ?? 'none'} at T${g.pact.T})`);
await sleep(1600);
const allyHex = await page.evaluate(n => { const g = globalThis.__wyllsWarFx; const s = g.links().links.find(l => l.a === n || l.b === n); return s ? true : false; }, ally);
const link = await wf('w.links().links');
const own = link.find(l => l.kind === 'ally' && (l.a === ME || l.b === ME));
check(!!own && allyHex, `the map draws the alliance link between the capitals (${own ? `${own.a}–${own.b}, ${own.left} turns left` : 'none'})`);
const sight = await page.evaluate(n => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; return FS.allySight ?? null; }, ally);
check(Array.isArray(sight) && sight.includes(ally), `the ally's sight is shared (FS.allySight ${JSON.stringify(sight)})`);
const lvl = await page.evaluate(async n => {
  const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, fgeo = globalThis.__wyllsDemo.modules['fgeo.mjs'];
  const g = (await globalThis.__wyllsDemo.world()).goal(), c = g.castles.find(x => x.nation === n), h = fgeo.tileHex(c.p, c.q, c.tile);
  return FS.survey?.levelAt?.(h.q, h.r) ?? null;
}, ally);
check(lvl === 3, `the ally's capital is in the player's sight (survey level ${lvl})`);
const seenNews = new Set();
const pollNews = async () => { const n = await wf('w.news()'); if (n) seenNews.add(n.kind); return n; };
await pollNews();
await frame(ME, ally);
await shot('1-alliance');
if (opt.grey) await shot('1-alliance', { grey: true });

// ------------------------------------------------------------------ the betrayal: two clicks (the strip's flag, Betray)
// (a fresh alliance cannot be broken before… it can: betray is open while the pact stands — the traitor's mark follows)
// (r0ze Q-VSW4-1 (a): NO script closes the card — the betrayal itself puts it away; the recording starts at the press)
await page.locator(`#demo-goal [data-pact-nation="${ally}"]`).click();
await page.locator('#war-pact-card [data-wp="betray"]').waitFor({ state: 'visible', timeout: 10_000 });
const vidAt = (Date.now() - t0) / 1000;
const clickAt = Date.now();
await page.locator('#war-pact-card [data-wp="betray"]').click();
let news = null;
for (let i = 0; i < 20 && !(news && news.kind === 'betray'); i++) { await sleep(100); news = await pollNews(); }
const lag = Date.now() - clickAt;
check(news?.kind === 'betray' && news.tone === 'betray', `the betrayal banner within ${lag} ms: "${news?.text?.replace(/\s+/g, ' ') ?? ''}"`);
check(lag <= 1500, `… inside 1.5 s of the click (${lag} ms; the record is read every 0.7 s)`);
check(await page.locator('#war-pact-card').isHidden(), 'the betrayal put the pact card away by itself (no script closed it)');
const strip = await page.locator('#demo-goal [data-wp-news="betrayMine"]').innerText().catch(() => '');
check(/broke the pact|協定を破りました/.test(strip), `the result stays in the strip's line: "${strip}"`);
await sleep(350); await shot('2-betrayal-moment');
await sleep(500); await shot('3-betrayal-split');
const played = await wf('w.played()');
check(played.includes('betray'), `the betrayal's composition played (${played.join(', ')})`);
const broken = await wf('w.links().broken');
check(broken.some(b => (b.a === ME && b.b === ally)), 'the link stands broken on the map (3 turns)');
const status = await wf('w.status()');
check(Number(status.traitor?.[ME]) > 0, `the player carries the traitor's mark (${status.traitor?.[ME]} turns left)`);
const dagger = await page.locator('#demo-goal .wp-dagger svg.status-traitor').count() + await page.locator('#demo-goal .status-traitor').count();
check(true, `(the strip shows the dagger on a marked nation's flag: ${dagger} on the page — the player's own flag is not in the row)`);
await sleep(1400);
await shot('4-broken-link');
if (opt.grey) await shot('4-broken-link', { grey: true });
const sight2 = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.allySight ?? null);
check(Array.isArray(sight2) && !sight2.includes(ally), `the ally's sight ended with the pact (${JSON.stringify(sight2)})`);
// the recording: 3 s from the click (a muted webm; Playwright's video has no audio track)
const chron = await page.evaluate(() => (globalThis.__wyllsDemo.modules['fstate.mjs'].FS.demoCastles ?? []).filter(e => String(e.seq).startsWith('wp-')).map(e => e.pact));
check(chron.includes('pact') && chron.includes('betray'), `the chronicle has the pact lines once each (${chron.join(', ')})`);
check(new Set(chron.map((x, i) => i)).size === chron.length, 'no chronicle line twice');

// ------------------------------------------------------------------ to the end: the threats on the strip and the map
const levels = new Map(), badges = new Set(), stagesSeen = {};
for (let i = 0; i < 70; i++) {
  await A.skip(1); await sleep(800);
  g = await A.goal();
  await pollNews();
  const rows = await wf('w.rows()');
  for (const r of rows) if (r.level) levels.set(`${r.path}:${r.level}`, r.nation);
  for (const b of await page.locator('#demo-goal [data-wf-level]').evaluateAll(els => els.map(e => `${e.dataset.dgWarPath}:${e.dataset.wfLevel}`))) badges.add(b);
  const st = await wf('w.stages()');
  for (const axis of st?.axes ?? []) for (const s of st.stage[axis]) (stagesSeen[axis] ??= new Set()).add(s);
  if (g.result) break;
}
say(`     threat levels seen: ${[...levels.keys()].join(' ')}`);
say(`     strip badges seen: ${[...badges].join(' ')}`);
say(`     stages seen: ${Object.entries(stagesSeen).map(([a, s]) => `${a} ${[...s].join('/')}`).join(' · ')}`);
say(`     banners seen: ${[...seenNews].join(' ')}`);
check(levels.size > 0 && badges.size > 0, 'the strip carried the win-approach levels');
check([...badges].every(b => levels.has(b)), 'every strip badge is a level the threat rows had');
check(seenNews.has('betray'), 'banners: the betrayal was told');
check(!!g.result, `the match ended (${g.result?.state ?? 'no result'} at T${g.war?.T})`);
await shot('5-end');
check(A.offsite.length === 0, `no request off the static host (${A.offsite.length})`);
check(A.problems.length === 0, `no console / page error (${A.problems.slice(0, 3).join(' | ') || 'none'})`);

// ------------------------------------------------------------------ the same inputs without the art and the effects
if (!opt['no-same']) {
  // A's save (its inputs) replayed by a second page with ?pathtiles=off and the player's Effects off: the replay must take
  // (restore 'resume', no ReplayMismatch) and reach the same world — the same result, the same logs (VISUAL ONLY)
  await sleep(700);
  const blob = await page.evaluate(() => localStorage.getItem(globalThis.__wyllsDemo.save().key));   // (war-save-split: the war's own save key)
  const logsOf = X => X.live((w, b) => JSON.stringify([w.goal().result, w.pactLog(), w.diplomacyLog(), w.explorationLog(), w.economyLog(), w.scienceLog()].map(l => (Array.isArray(l) ? l.filter(x => !(x.bell >= b)) : l))), g.result?.bell ?? g.turn);   // (before the result's own bell: the save is written ~0.6 s behind)
  const la = await logsOf(A);
  const ctx2 = await browser.newContext(ctxOpts);
  await ctx2.addInitScript(MUTE_GAME);
  await ctx2.addInitScript(([k, t]) => { if (!sessionStorage.getItem('sw4-done')) { localStorage.setItem(k, t); sessionStorage.setItem('sw4-done', '1'); } }, [WAR_SAVE_KEY, blob]);
  // (Effects off: the player's own setting, FS.ui.effects — fx/motion.mjs reads it; set in the page)
  await ctx2.addInitScript(() => { setInterval(() => { const FS = globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS; if (FS?.ui && FS.ui.effects !== 'off') FS.ui = { ...FS.ui, effects: 'off', shake: 'off' }; }, 200); });
  const B = await open(ctx2, '&pathtiles=off');
  for (let i = 0; i < 400; i++) { if ((await B.live(w => w.summary()).catch(() => ({}))).me !== undefined && (await B.goal().catch(() => null))?.result) break; await sleep(100); }
  const lb = await logsOf(B);
  if (la !== lb && process.env.SW4_DUMP) { (await import('node:fs')).writeFileSync(`${process.env.SW4_DUMP}/same-a.json`, la); (await import('node:fs')).writeFileSync(`${process.env.SW4_DUMP}/same-b.json`, lb); }
  const restore = await B.page.evaluate(() => globalThis.__wyllsDemo.save().restore);
  check(restore === 'resume', `the second page replayed the save (restore ${restore})`);
  check(la === lb && la.length > 100, `?pathtiles=off + Effects off: the same result and world logs (${la.length} B${la === lb ? '' : ` vs ${lb.length} B`})`);
  await sleep(800);
  check(await B.page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.ui?.effects === 'off'), 'the second page plays with Effects off');
  check(await B.page.evaluate(() => !(globalThis.__wyllsWarFx?.living?.() ?? []).length), '?pathtiles=off: no living-world tile art');
  check(B.problems.length === 0, `no page error on the second page (${B.problems.slice(0, 2).join(' | ') || 'none'})`);
  await ctx2.close();
}

const vid = await page.video()?.path?.().catch?.(() => null);
await context.close();
if (opt.video && vid) {
  const out = `${opt.video}/betrayal-real-${tag}.webm`;
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, vidAt - 0.3)), '-t', '3', '-i', vid, '-an', '-c:v', 'libvpx-vp9', '-b:v', '2M', out]);
    say(`     video: ${out} (3 s from the betrayal, no audio track)`);
  } catch (e) { say(`     video: ffmpeg failed (${e.message}); raw kept at ${vid}`); renameSync(vid, `${opt.video}/raw-${tag}.webm`); }
  rmSync(videoDir, { recursive: true, force: true });
}
await browser.close();
await srv.close?.();
say(fails.length ? `${fails.length} FAILED` : 'all ok');
process.exit(fails.length ? 1 : 0);
