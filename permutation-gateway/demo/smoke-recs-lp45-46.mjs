#!/usr/bin/env node
// recs-lp45-46 (owner r0ze 2026-12-02 12:04 「おまかせでがっつり」: Q-LP45-1/2, Q-LP46-1..3, Q-FL46-1 as their recommended
// options) in headless Chromium (playwright-core): the built dist/ AT the Pages host name (routed in the browser, as
// smoke-exploration.mjs; no socket), a fresh profile, muted.
//
//   node smoke-recs-lp45-46.mjs [--lang en|ja] [--view 1440x900] [--mobile] [--nation 1] [--fast 8] [--shots DIR] [--result]
//
// A player who joins and gives no order (a science-free, host-free middle game, as loop-play45's idle/science players):
//   1  the goal card's race line stands under its header — folded too — "Race: … · You: …" / 「競争：… · あなた：…」 (or "Closest rival: …" / 「いちばん近いライバル：…」, recs-lp48)
//   2  "While you wait" → Looking ahead: an idle food line names no Farm; its buttons are page orders (Build / Train) that
//      the world takes when pressed (the order log), and a phone's guide row stuck on "Open the build list" carries one
//   3  --result: on to the result (a rival's win): the result screen's "Final standings" (6 rows, the winner first) and
//      the Keep-looking note; after Keep looking and 6 more turns the card's castle timers and map flag labels have not
//      moved (no ended line on the card since game-over-trim, Q-V785-1 ★)
// Always: no 'AI' / 'season' in what the page says, no page / console / HTTP error, no request leaving the host.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, nation: { type: 'string', default: '1' },
  lang: { type: 'string', default: 'en' }, fast: { type: 'string', default: '8' }, shots: { type: 'string' }, result: { type: 'boolean', default: false },
  origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  mobile: { type: 'boolean', default: false }, view: { type: 'string', default: '1440x900' }, mid: { type: 'string', default: '70' }, max: { type: 'string', default: '260' },
} });
const JA = opt.lang === 'ja', FAST = Math.max(1, Number(opt.fast) || 1);
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAG = `${opt.lang}-${opt.view}${opt.mobile ? '-m' : ''}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
const BANNED = /\bAI\b|season|シーズン/i;

const pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const base = `${new URL(opt.origin).origin}${pre}`, hostOrigin = new URL(base).origin;
const offsite = [];
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: TYPES['.html'], body: 'not found' });
}

const browser = await chromium.launch(muted({ headless: true }));
const [vw, vh] = opt.view.split('x').map(Number);
const context = await browser.newContext({ viewport: { width: vw, height: vh }, ...(opt.mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
await context.route('**/*', route);
const page = await context.newPage();
const problems = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
// (the host's audio device, not the page: a Mac with no output device logs this from the music bed's AudioContext — as test-gaps-25-cover.mjs)
page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });

const W = () => page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return { s: live.summary(), g: live.goal() }; });
const orders = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.map(o => ({ name: o.name, ok: o.ok, code: o.code ?? null })));
async function skip(turns) { for (let i = 0; i < turns; i++) { await sleep(12_000 / FAST); await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); } }
const FS = expr => page.evaluate(new Function(`const FS = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS; return (${expr});`));
const text = sel => page.evaluate(s => (document.querySelector(s)?.textContent ?? '').replace(/\s+/g, ' ').trim(), sel);
/** The wait panel's markup as the page renders it now (on a phone it lives in the raised sheet: read, not scrolled to). */
// (a phone: the panel and the guide row stand in the resting sheet — the drawer closed; after the join a drawer is open)
const panelOpen = async () => { for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(500); } await page.evaluate(() => { const b = document.querySelector('.waitp-tab[aria-expanded="false"]'); if (b) b.click(); }); await sleep(400); };

say(`recs-lp45-46 smoke (${opt.lang}, ${opt.view}${opt.mobile ? ' phone' : ''}, nation ${opt.nation}, fast x${FAST})`);
await page.goto(base + `?lang=${opt.lang}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
// (a phone held sideways: the demo first asks to turn it upright — "play sideways anyway" goes on, as smoke-trav-place.mjs)
await sleep(1500);
if (await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; })) { await page.locator('#demo-upright [data-du="go"]').click(); await sleep(600); }
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
let w = null;
for (let i = 0; i < 120 && !(w?.g.posted); i++) { await sleep(250); w = await W(); }
check(w?.g.posted !== null && w?.g.posted !== undefined, `joined (turn ${w?.g.posted})`);
await skip(Number(opt.mid));
w = await W();
say(`  mid game: turn ${w.g.turn}, stores ${JSON.stringify(w.s.me?.stores)}`);

// 1 the race line, under the header (folded or not) — with the drawer closed: over an open drawer a phone puts the whole card
//   away when there is no room (667x375; goalhud.mjs fit, dg-off), the race line with it
await panelOpen();
const race = await text('#demo-goal .dg-race');
const folded = await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'));
const raceBox = await page.evaluate(() => { const r = document.querySelector('#demo-goal .dg-race')?.getBoundingClientRect(); return r ? { w: r.width, h: r.height, top: r.top, bottom: r.bottom } : null; });
check(JA ? /^(競争|いちばん近いライバル)：.+ · あなた：/.test(race) : /^(Race|Closest rival): .+ · You: /.test(race), `1 the race line: "${race}" (card ${folded ? 'folded' : 'open'})`);
check(!!raceBox && raceBox.h > 0 && raceBox.w > 0 && raceBox.bottom <= vh, `1 the race line is on screen ${JSON.stringify(raceBox)}`);
check(!BANNED.test(race), '1 the race line says no banned word');
await shot(page, '01-race');

// 2 the outlook's presses
await panelOpen();
const outlook = await page.evaluate(() => [...document.querySelectorAll('.waitp-a')].map(li => ({ kind: li.dataset.waitOutlook, text: li.textContent.replace(/\s+/g, ' ').trim(), acts: [...li.querySelectorAll('[data-wait-do]')].map(b => ({ act: b.dataset.act ?? null, dg: b.dataset.dgAct ?? null, item: b.dataset.item ?? null, label: b.textContent.trim() })) })));
say(`  outlook: ${JSON.stringify(outlook)}`);
const idle = outlook.find(x => x.kind === 'idle');
check(outlook.some(x => x.acts.length), `2 an outlook line has a press (${outlook.map(x => `${x.kind}:${x.acts.length}`).join(', ')})`);
if (idle && /(Food|食料) \d/.test(idle.text)) check(!idle.acts.some(a => a.act === 'build' && a.item === '0') && !/Farm|農場/.test(idle.text.split(/It can pay for|使い道/)[1] ?? ''), `2 food idle: no Farm named or offered ("${idle.text}")`);
check(!outlook.some(x => BANNED.test(x.text)), '2 the outlook says no banned word');
await shot(page, '02-outlook');
if (opt.mobile) {
  const row = await page.evaluate(() => { const b = document.querySelector('.next-row-go'); return b ? { act: b.dataset.act, item: b.dataset.item ?? null, text: b.textContent.replace(/\s+/g, ' ').trim() } : null; });
  say(`  phone guide row: ${JSON.stringify(row)}`);
  check(!row || !/Open the build list|建設をひらく/.test(row.text) || !outlook.some(x => x.acts.some(a => a.act)), `2 the phone row is not stuck on "Open the build list" while an outlook line can act (${row?.text})`);
}
// press the first page-order button the outlook offers: the world takes the order
const go = outlook.flatMap(x => x.acts).find(a => a.act);
if (go) {
  const before = (await orders()).length;
  await page.evaluate(a => { const b = [...document.querySelectorAll('[data-wait-do]')].find(x => x.dataset.act === a.act && (x.dataset.item ?? null) === a.item); b?.scrollIntoView({ block: 'center' }); b?.click(); }, go);
  let got = null;
  for (let i = 0; i < 60 && !got; i++) { await sleep(100); got = (await orders()).slice(before).find(o => o.name === (go.act === 'build' ? 'Build' : 'Train')) ?? null; }
  check(!!got?.ok, `2 "${go.label}" from the panel: the world took the order (${got ? (got.ok ? 'accepted' : `refused ${got.code}`) : 'not sent'})`);
  await sleep(800); await shot(page, '03-pressed');
}

// 3 the result
if (opt.result) {
  let res = null;
  for (let i = 0; i < Number(opt.max) && !res; i += 5) { await skip(5); w = await W(); res = w.g.result; }
  check(!!res, `3 a result (${res ? `${res.state} at turn ${res.bell}, ${JSON.stringify(res.paths ?? res.nations)}` : 'none'})`);
  if (res) {
    await page.locator('#demo-result').waitFor({ timeout: 15_000 }).catch(() => {});
    const rows = await page.evaluate(() => [...document.querySelectorAll('#demo-result [data-dr-stand]')].map(li => ({ n: Number(li.dataset.drStand), won: li.dataset.drWon === '1', text: li.textContent.replace(/\s+/g, ' ').trim() })));
    const note = await text('#demo-result [data-dr-note]');
    say(`  standings: ${JSON.stringify(rows)}`);
    check(rows.length === 6 && rows[0].won && res.nations.includes(rows[0].n), `3 Final standings: 6 nations, the winner first`);
    check(!note, `3 no Keep-looking note under the standings (ui-trim-1217): "${note}"`);
    const fit = await page.evaluate(() => { const c = document.querySelector('#demo-result .dr-card'), r = c?.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom, scroll: c.scrollHeight > c.clientHeight } : null; });
    check(!!fit && fit.top >= 0 && fit.bottom <= vh + 1, `3 the result card fits the screen (scrolls inside: ${fit?.scroll}) ${JSON.stringify(fit)}`);
    const dialog = await text('#demo-result');
    check(!BANNED.test(dialog), '3 the result screen says no banned word');
    await shot(page, '04-result');
    await page.locator('#demo-result [data-dr="look"]').click();
    await sleep(800);
    const snap = () => page.evaluate(() => ({ subs: [...document.querySelectorAll('#demo-goal li[data-castle], #demo-goal li')].map(li => li.textContent.replace(/\s+/g, ' ').trim()).join(' | '), flags: [...document.querySelectorAll('#demo-castles .demo-castle span')].map(s => s.textContent).join(','), ended: (document.querySelector('#demo-goal [data-dg-ended]')?.textContent ?? '').trim(), race: !!document.querySelector('#demo-goal .dg-race') }));
    const a = await snap();
    await skip(6);
    const b = await snap();
    // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: the card no longer says "The game is over: … the rival nations
    //  have stopped … Orders still go through …"; the frozen rows and flags below are what show the stop)
    // (verify-pr786: a war that ends on time keeps its "The match is over on time: …" line — Q-GOT-1, kept as built — so
    //  the check is that none of the removed sentence's words are left, not that the line is empty)
    check(!(JA ? /ゲームは終わりました：|命令はまだ通ります|結果は変わりません|ライバルの国々は止まり/ : /The game is over:|Orders still go through|no longer change the result|rival nations have stopped/).test(b.ended)
      && (b.ended === '' || (JA ? /^試合は時間切れで終わりました：/ : /^The match is over on time: /).test(b.ended)), `3 the card has no "game is over" line (a time-up keeps its own): "${b.ended}"`);
    check(a.subs === b.subs && a.flags === b.flags, `3 six turns after Keep looking: the card's rows and the map's flag labels stand (flags "${b.flags}")`);
    check(!b.race, '3 no race line after the result');
    await page.evaluate(() => { const c = document.getElementById('demo-goal'); if (c?.classList.contains('folded')) c.querySelector('[data-dg="fold"]')?.click(); });
    await sleep(500); await shot(page, '05-after');
  }
}
check(!problems.length, `no page / console / HTTP error${problems.length ? `: ${problems.slice(0, 4).join(' | ')}` : ''}`);
check(!offsite.length, `no request left the host${offsite.length ? `: ${offsite.slice(0, 3).join(', ')}` : ''}`);
await browser.close();
say(fails.length ? `FAILED ${fails.length}: ${fails.join(' / ')}` : 'all checks passed');
process.exit(fails.length ? 1 : 0);
