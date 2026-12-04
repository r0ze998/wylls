#!/usr/bin/env node
// test-gaps-33 (#429 recs-lp45-46 + #427, merged over #389's freeze): the goal card's ONE race line on the BUILT page,
// joined, in a real browser — what PR CI never saw.
//
// #429's own browser check (smoke-recs-lp45-46.mjs) joins through the page's Join button and so signs: key-tests / by
// hand only, in no PR-CI job; the reload and after-result browser checks were the verifier's and the merger's
// (verify-race race-probe, merge-429 live-smoke: evidence only). The Node tests read goalhud's functions; none sees the
// page draw the line: its place under the header, that a FOLDED card still shows it (the card is folded on a phone),
// that it is on screen and not covered, that the page's own poll moves the count, that it leaves at the result.
// Here, in a clean browser (the bundle routed at the real Pages host name, no server, no socket, any other request
// refused and counted), joined by the world's own keyless test join (`testPlay.join`: the Join button is never pressed,
// nothing signs — as test-gaps-22-relations.mjs / test-gaps-32-real.mjs), a player who gives no order, EN desktop and
// JA phone:
//   1  once the goal is posted: ONE race line, between the card's header and its body, shown, on screen (on a phone
//      also the top element at its own centre) — card unfolded AND folded; "Race: … · You: …" / 「競争：… · あなた：…」; no "AI" / "season";
//   2  the rival science count on the page, read every third turn to the result: one line in its place each time,
//      "about N turns" within 3 of the turn the rival's third tech came (exactness is the Node test's: the page's own
//      clock and poll read 0–2 high — verify-race N1), and it never goes up;
//   3  the last readings name a nation that won, by science;
//   4  the result: the result screen's Final standings (6 rows, winners first); after Keep looking NO race line on the
//      card — at once and 6 turns on — while the card stands frozen at the result's turn (#389);
//   every run: nothing signed but the load-time Ed25519 preflight, no request off the site, no non-GET, no page error.
//
//   node test-gaps-33-race.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--parallel 2]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, parallel: { type: 'string', default: '2' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });

// ------------------------------------------------------------------ the bundle at origin + prefix (smoke.mjs routedHost)
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
function router(offsite) {
  return async r => {
    const u = new URL(r.request().url());
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
    if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
    if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
    const full = rel === null ? null : await file(rel);
    if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    const nf = await file('404.html');
    return r.fulfill({ status: 404, contentType: nf ? TYPES['.html'] : 'text/plain', body: nf ? await readFile(nf) : 'not found' });
  };
}
// signatures: the load-time Ed25519 test (seed 0x07, fixed text) counted apart from every other (smoke.mjs, test-gaps-17-save.mjs)
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign || !S?.importKey) return;
  const PRE = 'Wylls demo preflight', preKeys = new WeakSet();
  const bytes = d => { try { return d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null; } catch { return null; } };
  const SEEDS = { 7: 'preflight', 17: 'dev', 34: 'session' };
  const seedOf = d => { const b = bytes(d); if (!b || b.length !== 48) return null; const x = b.subarray(16); return x.every(y => y === x[0]) ? SEEDS[x[0]] ?? null : null; };
  const importKey = S.importKey, generateKey = S.generateKey, sign = S.sign;
  globalThis.__smokeSigns = 0; globalThis.__smokePreflight = 0; globalThis.__smokeOtherKeys = [];
  S.importKey = async function (...a) {
    const k = await importKey.apply(this, a);
    const priv = a[0] === 'pkcs8' || (a[0] === 'jwk' && a[1]?.d != null);
    if (priv) { const seed = a[0] === 'pkcs8' ? seedOf(a[1]) : null; if (seed === 'preflight') preKeys.add(k); else if (!seed) globalThis.__smokeOtherKeys.push(`importKey ${a[0]}`); }
    return k;
  };
  if (generateKey) S.generateKey = function (...a) { globalThis.__smokeOtherKeys.push(`generateKey ${a[0]?.name ?? a[0]}`); return generateKey.apply(this, a); };
  S.sign = function (...a) {
    let txt = null; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(bytes(a[2])); } catch {}
    if (txt === PRE && preKeys.has(a[1])) globalThis.__smokePreflight++; else globalThis.__smokeSigns++;
    return sign.apply(this, a);
  };
}

const AI = /\bA\.?I\.?\b|人工知能|\bNPC\b|\bCPU\b|\bbot\b|season|シーズン/i;
const NAMES = { en: ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], ja: ['アステル', 'ボレアリス', 'シンダー', 'ダンマー', 'エンバー', 'フィヨルダル'] };
// (#433 recs-lp48, owner Q-LP48-2 (a): an untimed great-work rival is "Closest rival: …" / 「いちばん近いライバル：…」)
const LINE = { en: /^(?:Race|Closest rival): .+ · You: .+$/, ja: /^(?:競争|いちばん近いライバル)：.+ · あなた：.+$/ };
const COUNT = { en: /\(science (\d)\/3\) — about (\d+) turns? to win/, ja: /（科学 (\d)\/3）勝利まで約(\d+)ターン/ };
const DONE = { en: /\(science [23]\/3\) — its win is being confirmed/, ja: /（科学 [23]\/3）勝ちを確かめています/ };   // (at 2/3 for one turn: D-verify-race-5)

async function run(browser, { name, lang, w, h, touch }) {
  const lines = [], fails = [];
  let oks = 0;
  const check = (ok, what) => { lines.push(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what}`); if (ok) oks++; else fails.push(`[${name}] ${what}`); return ok; };
  const say = what => lines.push(`     [${name}] ${what}`);
  const view = touch ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: h } };
  const context = await browser.newContext({ ...view, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const shot = async n => { if (opt.shots) await page.screenshot({ path: join(opt.shots, `${name.replace(/[^\w-]+/g, '_')}-${n}.png`) }).catch(() => {}); };
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const turns = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(60); } };
  const tidy = async () => {
    await page.keyboard.press('Escape').catch(() => {});
    for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible').first(); if (await b.count()) await b.click({ timeout: 1500 }).catch(() => {}); await sleep(150); }
    for (let i = 0; i < 4; i++) await page.locator('[data-act="mile-close"]:visible').first().click({ timeout: 400 }).catch(() => {});
  };
  // folded as the page means it (goalhud render): the player's own fold, or squeezed to its header by the left column
  // ("While you wait" open on a desktop: dg-short) and not opened over it with "Show" (dg-forced)
  const folded = () => page.evaluate(() => { const c = document.getElementById('demo-goal')?.classList; return c ? c.contains('folded') || (c.contains('dg-short') && !c.contains('dg-forced')) : null; });
  // (the card redraws with every poll, 700 ms: the button is pressed in the page, in one task)
  const fold = async want => { for (let i = 0; i < 3 && (await folded()) !== want; i++) { await page.evaluate(() => document.querySelector('#demo-goal [data-dg="fold"]')?.click()); await sleep(500); } return (await folded()) === want; };
  // the race line as the page draws it now, with the world's turn read in the same task
  const race = () => page.evaluate(async () => {
    const x = await globalThis.__wyllsDemo.world(), g = x.goal(), c = document.getElementById('demo-goal'), ps = c ? [...c.querySelectorAll('.dg-race')] : [];
    const out = { turn: g?.turn ?? null, result: !!g?.result, n: ps.length, cls: c?.className ?? null };
    if (ps.length !== 1) return out;
    const p = ps[0], r = p.getBoundingClientRect(), cr = c.getBoundingClientRect(), head = c.querySelector('header'), body = c.querySelector('.dg-body'), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { ...out, text: p.textContent, nation: p.dataset.dgRace, path: p.dataset.dgRacePath, h: Math.round(r.height), w: Math.round(r.width),
      inView: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, inCard: r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1, top: !!top && (top === p || p.contains(top)), over: top && top !== p ? `${top.tagName}#${top.id}.${String(top.className).slice(0, 40)} in ${top.closest('[id]')?.id}` : null,
      afterHeader: !!head && !!(head.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING) && !head.contains(p),
      beforeBody: !!body && !!(p.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING) && !body.contains(p), shown: getComputedStyle(p).display !== 'none' && getComputedStyle(p).visibility !== 'hidden' };
  });
  const placed = r => r.n === 1 && r.afterHeader && r.beforeBody && r.shown && r.h > 0 && r.inView && r.inCard && r.top;
  // (D-test-gaps-33-2 / Q-TG33-2: squeezed to its header by the open left column — a desktop, "While you wait" — the card
  //  is 41 px high and the race line is cut off under it until "Show" is pressed; said, not failed, in that state)
  const squeezed = r => /\bdg-short\b/.test(r.cls ?? '') && !/\bdg-forced\b|\bfolded\b/.test(r.cls ?? '');
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    if (!check(await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false), 'the nation picker shows')) return { lines, fails, oks };
    await sleep(2500);
    const j = await world(x => x.testPlay.join(0));
    check(j?.ok === true, `joined nation 0 by the world's keyless test join (${JSON.stringify(j)?.slice(0, 80)})`);
    // on to the rivals' first tech (the world's turn ~79): a science rival with a count
    let r = null, seenSqueezed = 0;
    for (let i = 0; i < 70; i++) { await turns(1); const g = await world(x => { const g = x.goal(); return { turn: g.turn, k: Math.max(...(g.science?.known ?? [0])) }; }); if (g.k >= 1) break; }
    // (a new warning — the rival's first tech — holds the card open while it flashes, goalhud FLASH_MS 9 s: wait it out)
    await sleep(10_500); await tidy();
    // (a closing drawer — "While you wait" — fades out over the card for a moment and still takes the pointer: wait it out)
    const free = await page.waitForFunction(() => { const b = document.querySelector('#demo-goal [data-dg="fold"]'), r = b?.getBoundingClientRect(), top = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null; return !!top && !!top.closest('#demo-goal'); }, null, { timeout: 10_000 }).then(() => true, () => false);
    check(free, 'the goal card\'s Fold button takes the pointer');
    // ---------------------------------------------------------------- 1: the line's place, card unfolded and folded
    for (const want of touch ? [true, false, true] : [false, true, false]) {
      check(await fold(want), `the card is ${want ? 'folded' : 'unfolded'}`);
      await sleep(900);
      r = await race();
      if (squeezed(r)) { say(`KNOWN (D-test-gaps-33-2): the card is squeezed to its header by the left column and the race line is cut off (in the card ${r.inCard}, on top ${r.top}, over it ${r.over}) — ${JSON.stringify(r).slice(0, 200)}`); seenSqueezed++; await shot('1-squeezed'); }
      else check(placed(r), `1: one race line under the header, before the body, inside the card, on screen and on top — card ${want ? 'FOLDED' : 'unfolded'} (${JSON.stringify(r)})`);
      check(LINE[lang].test(r.text ?? ''), `1: "${r.text}"`);
      await shot(`1-${want ? 'folded' : 'unfolded'}`);
    }
    check(!AI.test(r.text ?? '') && COUNT[lang].test(r.text ?? ''), `1: a science rival with a count, no "AI"/"season": "${r.text}"`);
    // ---------------------------------------------------------------- 2: the count, turn by turn, to the result
    // (read as the view shows it by itself: a phone's card folded, a desktop's open)
    check(await fold(touch), `the card is ${touch ? 'folded' : 'open'} for the readings`);
    const reads = [];
    let res = null;
    for (let i = 0; i < 110 && !res; i++) {
      await turns(1);
      if (i % 3 === 0) {
        await sleep(1100);   // (the card's poll: 700 ms)
        const x = await race();
        if (!x.result) reads.push(x);
      }
      res = await world(x => x.goal()?.result ?? null);
    }
    check(!!res && res.state === 'lost' && (res.paths ?? []).some(p => p.path === 'science'), `a rival won by science (${JSON.stringify(res)?.slice(0, 160)})`);
    const at = await world(x => x.goal().science.at);
    const third = at.map(row => { const b = row.filter(Number.isInteger).sort((x, y) => x - y); return b.length >= 3 ? b[2] : null; });
    check(reads.length >= 15 && reads.every(placed), `2: ${reads.length} readings on the way, each one line in its place (${reads.filter(x => !placed(x)).length} not: ${JSON.stringify(reads.find(x => !placed(x)) ?? null)})`);
    if (seenSqueezed) say(`the squeezed card hid the line ${seenSqueezed} time(s) in step 1`);
    check(reads.every(x => LINE[lang].test(x.text) && !AI.test(x.text)), `2: every reading is the race line, no "AI"/"season"`);
    const counts = reads.map(x => { const m = x.text.match(COUNT[lang]); return m ? { turn: x.turn, nation: Number(x.nation), k: Number(m[1]), n: Number(m[2]), path: x.path } : null; }).filter(Boolean);
    // (headless, mid-turn, the count is exact — the Node test; in a page whose own clock also runs between the skips and
    //  whose card polls every 700 ms the reading is 0–2 high (verify-race N1): "about", within 3 here)
    const errOf = c => (third[c.nation] === null ? null : c.turn + c.n - third[c.nation]);
    const off = counts.filter(c => { const e = errOf(c); return e === null || Math.abs(e) > 3; });
    check(counts.length >= 12 && counts.filter(c => c.k >= 2).length >= 6 && off.length === 0, `2: ${counts.length} readings "about N turns": each within 3 of the turn the rival's third tech came (t${third.filter(x => x !== null).join('/t')}) (errors ${counts.map(errOf).join(' ')}; ${off.length} off: ${JSON.stringify(off.slice(0, 3))})`);
    check(counts.every((c, i) => i === 0 || c.nation !== counts[i - 1].nation || c.n < counts[i - 1].n), `2: the count goes down (${counts.map(c => c.n).join(' ')})`);
    say(`first "${reads[0]?.text}" (t${reads[0]?.turn}); last "${reads[reads.length - 1]?.text}" (t${reads[reads.length - 1]?.turn})`);
    // ---------------------------------------------------------------- 3: the last readings name a winner, by science
    const tail = reads.slice(-4);
    check(tail.length === 4 && tail.every(x => x.path === 'science' && res.nations.includes(Number(x.nation)) && x.text.includes(NAMES[lang][Number(x.nation)]) && (COUNT[lang].test(x.text) || DONE[lang].test(x.text))), `3: the last readings name a winner by science (${tail.map(x => x.text.split(' · ')[0]).join(' | ')})`);
    // ---------------------------------------------------------------- 4: the result
    await sleep(2500);
    const stand = await page.evaluate(() => [...document.querySelectorAll('#demo-result [data-dr-stand]')].map(li => ({ n: Number(li.dataset.drStand), won: li.hasAttribute('data-dr-won') })));
    await shot('4-result');
    check(stand.length === 6 && stand.slice(0, res.nations.length).every(x => x.won && res.nations.includes(x.n)) && stand.slice(res.nations.length).every(x => !x.won), `4: Final standings — 6 rows, the winners first (${JSON.stringify(stand)})`);
    await page.locator('#demo-result [data-dr="look"]').first().click({ timeout: 10_000 }).catch(e => say(`Keep looking: ${e.message.split('\n')[0]}`));
    await sleep(1200); await tidy();
    const frozen = () => page.evaluate(() => { const c = document.getElementById('demo-goal'); return { race: c.querySelectorAll('.dg-race').length, sci: c.querySelector('[data-dg-sci-frozen]')?.dataset.dgSciFrozen ?? null, len: c.innerText.length }; });
    for (const want of [false, true]) {
      await fold(want); await sleep(900);
      const f = await frozen();
      check(f.race === 0, `4: after the result NO race line on the card — ${want ? 'folded' : 'unfolded'} (${JSON.stringify(f)})`);
      if (!want) check(f.sci === String(res.bell), `4: the card stands frozen at the result's turn ${res.bell} (science part: ${f.sci})`);
    }
    await turns(6); await sleep(1500);
    await fold(false); await sleep(700);
    const f6 = await frozen();
    await shot('4-after');
    check(f6.race === 0 && f6.sci === String(res.bell), `4: 6 turns on: still no race line, still frozen at ${res.bell} (${JSON.stringify(f6)})`);
    const signs = await page.evaluate(() => [globalThis.__smokeSigns ?? 0, globalThis.__smokePreflight ?? 0, globalThis.__smokeOtherKeys ?? []]);
    check(signs[0] === 0 && signs[1] <= 1 && signs[2].length === 0, `nothing signed but the load-time preflight (other ${signs[0]}, preflight ${signs[1]}, keys ${signs[2].join(',') || 'none'})`);
    const log = await page.evaluate(() => ({ blocked: globalThis.__wyllsDemo.log.blocked }));
    check(offsite.length === 0 && log.blocked.length === 0, `no request off the site, no non-GET (${[...offsite, ...log.blocked].slice(0, 3).join(' ')})`);
    check(problems.length === 0, `no page / HTTP error${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`);
  } catch (e) {
    check(false, `the run threw: ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
  return { lines, fails, oks };
}

const ONLY = process.env.TG33_ONLY;
const RUNS_ALL = [{ name: 'en 1440x900', lang: 'en', w: 1440, h: 900, touch: false }, { name: 'ja 390x844 touch', lang: 'ja', w: 390, h: 844, touch: true }];
const RUNS = RUNS_ALL.filter(r => !ONLY || r.name.startsWith(ONLY));
const browser = await chromium.launch(muted({ headless: true }));
const results = [];
try {
  const queue = [...RUNS];
  await Promise.all(Array.from({ length: Math.max(1, Number(opt.parallel) || 1) }, async () => {
    for (let r; (r = queue.shift());) { const out = await run(browser, r); results.push({ r, ...out }); console.log(out.lines.join('\n')); }
  }));
} finally {
  await browser.close();
}
const fails = results.flatMap(x => x.fails), oks = results.reduce((n, x) => n + x.oks, 0);
console.log(fails.length ? `\n${fails.length} FAIL, ${oks} ok:\n  ${fails.join('\n  ')}` : `\nall test-gaps-33 race-line checks passed (${oks} ok, ${results.length} runs)`);
process.exit(fails.length ? 1 : 0);
