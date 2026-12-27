#!/usr/bin/env node
// launch-lane7 (2026-12-25): a WHOLE War match after joining, in the browser, on every pull request that touches the demo.
// The play-throughs that finish a match (war-next-check.mjs, solo-war-p6-check.mjs) press the start button, which signs, so
// they run by hand only: a match that never ended, or a page error in turn 40, stayed green. Here the bundle as deployed is
// opened at the real Pages host name (routed to the files, no network), the player joins by the in-page world's KEYLESS test
// join (as postjoin-landing-check.mjs) and plays by the script agent's simple rules (test/wylls-mcp.test.mjs): build, train,
// muster, march on the nearest rival castle, offer alliances — every order one that needs no signature. The page shows the
// match meanwhile; the turns are skipped ahead, --pace ms each, not waited for.
//   M1  joined without a signature, the match is posted at the turn it was joined in: its own count, of 75, starts there,
//       and the join takes no turn of its own
//   M2  turn by turn to a result, at turn 75 at the latest; the page's own turn dial catches up at every tenth turn and
//       stands at the last one at the end
//   M3  the player took part: orders of every kind were taken, and the world's log has battles
//   M4  the result screen comes by itself: a headline in the page's language, the match's turns, six nations ranked, the
//       player's among them
//   M5  "Keep looking" puts it away and the same finished match stays
//   M6  "Play again" on the goal card: a new war under a new seed, and a nation can be picked again
//   M7  no page / console / HTTP error, no request off the site, no non-GET, no signature
// Muted (scripts/browser/muted.mjs + the game's own sound off).
//
//   node war-match-check.mjs [--dir dist-war] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--views en:1440x900,ja:390x844]
//                            [--nation 1] [--pace 500] [--shots DIR]          (a view under 768 px wide is a phone)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-war', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, views: { type: 'string', default: 'en:1440x900,ja:390x844' }, nation: { type: 'string', default: '1' },
  pace: { type: 'string', default: '500' }, shots: { type: 'string' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
const ME = Number(opt.nation), PACE = Number(opt.pace), LAST = 75;

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${opt.prefix.replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const router = offsite => async r => {
  const q = r.request(), u = new URL(q.url());
  if (u.origin !== o || q.method() !== 'GET') { offsite.push(`${q.method()} ${u.href}`); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  return full ? r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) }) : r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

// ---------------------------------------------------------------- in the page
/** The game's own sound off before any script of the page runs. */
function gameMute() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ }
  document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
}
/** Every signature is counted, but for the page's load-time self-test. */
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return;
  const sign = S.sign; globalThis.__signs = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch { /* not text */ } if (t !== 'Wylls demo preflight') globalThis.__signs++; return sign.apply(this, a); };
}
/** One turn of the player's: its orders, by the script agent's rules (`first`: the first turn played, for the two buildings). → `{T, did: [[order, taken, code]], result}` */
async function turn([me, first]) {
  const w = await globalThis.__wyllsDemo.world(), g = w.goal(), s = w.summary(), m = s.me, T = g.war.T, did = [];
  if (g.result) return { T, did, result: g.result };
  const home = { p: m.village[0], q: m.village[1] }, note = (kind, r) => did.push([kind, !!r?.ok, r?.code ?? null]);
  if (first) for (const item of [0, 3]) note('build', w.order('Build', { item }, home));
  note('train', w.order('Train', { unit: 0, n: 200 }, null));
  if (m.reserve[0] >= 200) note('muster', w.order('Muster', { unit: 0, troops: m.reserve[0], tile: m.tile }, home));
  if (T % 6 === 0) {
    const away = new Set(m.marches.filter(Boolean).map(x => String(x.host))), far = c => Math.abs(c.p - home.p) + Math.abs(c.q - home.q);
    const army = m.hosts.filter(h => h.unit === 0 && h.troops >= 200 && h.stamina >= 54 && h.readyBell <= s.turn && !away.has(String(h.id))).sort((a, b) => b.troops - a.troops)[0];
    const castle = g.castles.filter(c => c.nation !== me && c.holder !== me).sort((a, b) => far(a) - far(b) || a.nation - b.nation)[0];
    if (army && castle) note('march', w.testPlay.march(army.id, { p: castle.p, q: castle.q, tile: castle.tile }));
  }
  // (alliances open at turn 10: demopact.mjs allyFrom. One rival a turn)
  if (T >= 10 && T < 16 && T - 10 !== me) note('offer', await (await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'offer', to: T - 10, kind: 'ally', share_pct: 35 }) })).json());
  return { T, did, result: null };
}

// ---------------------------------------------------------------- one match
async function match(browser, lang, width, height) {
  const phone = width < 768, tag = `${lang} ${width}x${height}`, t0 = Date.now(), offsite = [], problems = [];
  const context = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', router(offsite));
  await context.addInitScript(gameMute); await context.addInitScript(countSigns);
  const page = await context.newPage(), shot = name => (opt.shots ? page.screenshot({ path: `${opt.shots}/${lang}-${width}-${name}.png` }) : null);
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  // (the host's audio device, not the page: a machine with no output device logs this from the music bed's AudioContext)
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  try {
    // (a nation can be picked: the picker is there, and the load cover over it is gone)
    const open = async () => {
      await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
      await page.waitForFunction(() => { const c = document.getElementById('demo-cover'); return !c || c.hidden || getComputedStyle(c).visibility === 'hidden' || getComputedStyle(c).display === 'none'; }, null, { timeout: 60_000 });
    };
    await page.goto(`${o}${pre}?lang=${lang}`); await open();
    // (The world's first turn ends three seconds after the page first looks at it (build.mjs --delay), and a runner comes to
    //  this line at about that moment: the turn may end between the join and the reading behind it, and the match then stands
    //  at turn 1 with nothing wrong. So "turn 0" is not asked. The world's turn is read before the join (`was`) and after it
    //  (`is`): the match is posted at one of the two, and its count is exactly the turns since then. A turn may end there only
    //  because its time came: the world's clock ran no further meanwhile (`ran`, ms) than the real one (`real`), or the join
    //  itself took a turn. For a player the turn of the join is the shorter, the later in it the join comes, and nothing else
    //  changes: the rivals' moves, the castle guards and the end are all counted from `posted`.)
    const joined = await page.evaluate(async n => {
      const w = await globalThis.__wyllsDemo.world(), t0 = performance.now(), a = w.summary(), j = w.testPlay.join(n), g = w.goal(), b = w.summary(), real = Math.round(performance.now() - t0);
      return { ok: !!j?.ok, code: j?.code ?? null, war: globalThis.__wyllsDemo.war, player: g.player, was: a.turn, posted: g.posted, is: g.turn, T: g.war?.T ?? null, ran: Math.round(((b.turn - a.turn) * 600 + b.into - a.into) / 600 * a.turnSecs * 1000), real };
    }, ME);
    if (!check(joined.ok && joined.war === true && joined.player === ME && Number.isInteger(joined.posted) && joined.was <= joined.posted && joined.posted <= joined.is && joined.ran <= joined.real + 50 && joined.T === joined.is - joined.posted,
      `${tag} M1 joined nation ${ME} without a signature, the match is posted at the turn of the join (${JSON.stringify(joined)})`)) return;
    await sleep(2500); await shot('T00');

    const taken = {}, refused = {}, behind = []; let last = null, tens = 10;
    // (the page reads the world's clock every three seconds at most — app.mjs seasonLoop, clock.mjs pollCap —, so the dial
    //  comes after the turns skipped here: it is waited for at every tenth turn, not read at each — and once it has not come, no more)
    const dialAt = T => behind.length ? false : page.waitForFunction(T => Number(/(\d+)\s*\/\s*75/.exec(document.getElementById('bell-chip')?.textContent ?? '')?.[1] ?? -1) >= T, T, { timeout: 20_000 }).then(() => true, () => { behind.push(T); return false; });
    for (let n = 0; n < LAST + 10; n++) {
      last = await page.evaluate(turn, [ME, n === 0]);
      for (const [kind, ok, code] of last.did) if (ok) taken[kind] = (taken[kind] ?? 0) + 1; else refused[`${kind} ${code}`] = (refused[`${kind} ${code}`] ?? 0) + 1;
      if (last.result) break;
      if (last.T >= tens) { await dialAt(last.T); if (tens === 30) await shot('T30'); tens += 10; }
      await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
      await sleep(PACE);
    }
    const g = await page.evaluate(async () => { const w = await globalThis.__wyllsDemo.world(), x = w.goal(); return { result: x.result, posted: x.posted, battles: w.records().filter(r => r.kind === 41 && r.fields.engagements > 0).length };   // (41: ClashResolved)
     });
    const turns = g.result ? g.result.bell - g.posted : null;
    check(!!g.result && turns >= 1 && turns <= LAST, `${tag} M2 the match ended at turn ${turns} of ${LAST} (${g.result?.state ?? 'no result'}${g.result?.timeout ? ', time up' : ''})`);
    if (turns !== null) await dialAt(turns);
    check(tens > 10 && behind.length === 0, `${tag} M2 the page's turn dial followed: read at ${tens / 10 - 1} tens and at the end${behind.length ? `; it never came to turn ${behind.join(', ')}` : ''}`);
    check((taken.build ?? 0) === 2 && (taken.train ?? 0) >= 3 && (taken.muster ?? 0) >= 3 && (taken.march ?? 0) >= 3 && (taken.offer ?? 0) >= 1, `${tag} M3 the player's orders were taken: ${JSON.stringify(taken)} (refused: ${JSON.stringify(refused)})`);
    check(g.battles > 0, `${tag} M3 battles in the world's log: ${g.battles}`);

    await page.locator('#demo-result').waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
    await page.locator('#demo-result [data-dw="skip"]').click({ timeout: 3000 }).catch(() => {});   // (the timelapse, if it plays)
    await sleep(800); await shot('result');
    const r = await page.evaluate(() => { const b = document.getElementById('demo-result'), at = q => b?.querySelector(q)?.textContent.trim() ?? ''; return b && { head: at('h2'), state: b.dataset.result, turns: Number(b.querySelector('[data-dr-time]')?.dataset.drTime), rows: b.querySelectorAll('.dr-stand li').length, mine: Number(b.querySelector('.dr-stand li.dr-you')?.dataset.drStand ?? -1) }; });
    check(!!r && r.state === g.result?.state && r.turns === turns && r.rows === 6 && r.mine === ME && r.head !== '' && /[぀-ヿ一-鿿]/.test(r.head) === (lang === 'ja'), `${tag} M4 the result screen: ${JSON.stringify(r)}`);
    await page.locator('#demo-result [data-dr="look"]').click({ timeout: 5000 }).catch(() => {});
    await page.locator('#demo-result').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const now = () => page.evaluate(async () => { const x = (await globalThis.__wyllsDemo.world()).goal(); return { shown: !!document.getElementById('demo-result')?.getClientRects().length, posted: x.posted ?? null, result: !!x.result, seed: globalThis.__wyllsDemo.mode?.seed ?? null, signs: globalThis.__signs ?? null }; });
    const after = await now();
    check(!after.shown && after.result && after.posted === g.posted, `${tag} M5 "Keep looking" puts it away, the finished match stays`);
    await shot('after');
    await Promise.all([page.waitForEvent('load', { timeout: 30_000 }).catch(() => {}), page.locator('#demo-goal .dg-again').click({ timeout: 10_000 }).catch(e => problems.push(`"Play again": ${String(e.message).split('\n')[0]}`))]);
    const picker = await open().then(() => true, () => false), next = await now().catch(() => ({}));
    check(picker && next.result === false && next.posted === null && Number.isInteger(next.seed) && next.seed !== after.seed, `${tag} M6 "Play again": a new war (seed ${after.seed} → ${next.seed}), a nation can be picked`);
    await shot('again');
    check(after.signs === 0 && next.signs === 0, `${tag} M7 signatures: ${after.signs} in the match, ${next.signs} after "Play again"`);
  } finally {
    await context.close();
    check(problems.length === 0, `${tag} M7 no error on the page${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`);
    check(offsite.length === 0, `${tag} M7 nothing asked off the site${offsite.length ? `: ${[...new Set(offsite)].slice(0, 4).join(' | ')}` : ''}`);
    console.log(`     ${tag}: ${Math.round((Date.now() - t0) / 1000)} s`);
  }
}

const views = opt.views.split(',').map(v => /^(en|ja):(\d+)x(\d+)$/.exec(v.trim()));
if (!views.length || views.some(v => !v)) { console.error('--views en:1440x900,ja:390x844'); process.exit(64); }
const browser = await chromium.launch(muted({ headless: true }));
// (the views at the same time, each in a browser context of its own: about a minute for the two; a view that throws is a failure, and the other goes on)
try { await Promise.all(views.map(([v, lang, w, h]) => match(browser, lang, Number(w), Number(h)).catch(e => check(false, `${v} stopped: ${String(e?.message ?? e).split('\n')[0]}`)))); } finally { await browser.close(); }
console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
