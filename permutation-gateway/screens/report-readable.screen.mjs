// The battle report is readable (p3-report-screen-phone-readability, 2026-12-25): the player's page and the
// spectator's on the fixture server (server.mjs: a FIXTURE herald, no chain), a report opened as its row does, its sheet
// then given worst-case reports through the page's own renderer, at 390 x 844, 375 x 667 and 1440 x 900 in both languages. Measured in the browser: nothing runs out of the
// sheet or over other words, no text is cut, every key is large enough and can be reached. Muted; no storage holds a key.
//   PORT=<port> (default: any free one)   CSS_FILE=<conquest-hand.css to try instead: main's shows what was wrong>   SHOTS=<directory for pictures>
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

let srv, browser;
before(async () => { srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); browser = await chromium.launch(muted()); if (process.env.SHOTS) mkdirSync(process.env.SHOTS, { recursive: true }); });
after(async () => { await browser?.close(); await srv?.close(); });

function init(lang) {
  localStorage.setItem('ps-lang', lang); localStorage.setItem('ps-fintro:v1', '1');
  localStorage.setItem('ps-ffx:v1', JSON.stringify({ muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ on: false }));
}
const CASES = ['won', 'turned', 'unread', 'mismatch', 'spoils', 'watch', 'error', 'hidden', 'loading'];
/** One worst-case report, painted by the page's own report screen into its own sheet (kept there over the page's redraws). */
async function paint([kind, viewer]) {
  const R = await import('/frontier/screens/report.mjs'), { identityOf } = await import('/frontier/people/identity.mjs');
  const p = -12, q = 7, bell = 12041, ok = { ok: true };
  const arr = (id, faction, troops, posture, tile = 30, unit = 0) => ({ id: BigInt(id), faction, unit, troops: troops * 1000, posture, retreatBps: 0, tile, stamina: 60 });
  const end = (id, troops, k, tile = 30) => ({ arrival: true, id: BigInt(id), troops: troops * 1000, stamina: 40, fate: { kind: k, tile }, engaged: true });
  const big = kind !== 'turned';
  const arrivals = [arr(1, 1, big ? 12400 : 800, 2, 30, 1), arr(2, 1, 9800, 1, big ? 30 : 31, 2), arr(3, 5, 10250, 3), arr(4, 3, 8700, 1, 30, 3), arr(5, 2, 7650, 2, 31)];
  const args = { residents: [], arrivals, garrisons: [{ id: 90n, faction: 3, troops: 11500000, posture: 3, walls: 2, tile: 30 }, { id: 91n, faction: 6, troops: 640000, posture: 0, walls: 0, tile: 31 }] };
  const outcome = { engagements: 14, fighters: [end(1, big ? 10180 : 690, big ? 'Stays' : 'Withdrew'), end(2, 7300, 'Stays', big ? 30 : 31), end(3, 0, 'Destroyed'), end(4, 5120, 'Retreated'), end(5, 0, 'Destroyed', 31)],
    garrisons: [{ id: 90n, troops: big ? 0 : 11320000, attackersHold: big }, { id: 91n, troops: 197000, attackersHold: true }] };
  const steps = Object.fromEntries(R.VERIFY_STEPS.map(s => [s, kind === 'mismatch' && s !== 'kernel' ? { ok: s === 'digest' ? false : null, why: { digest: 'DigestMismatch', inputs: 'WrongProvinceBefore', recompute: 'NoProvinceBefore' }[s] ?? 'Prerequisite' } : ok]));
  const sig = '5'.repeat(44) + 'Kq7'.repeat(14);
  const report = { anchor: { key: `an:${bell},-1048571` }, cache: { key: `sd:${bell},-1048571,0` }, inputDigest: 'a7'.repeat(32), outcomeDigest: '3c'.repeat(32), decoded: { engagements: 14 }, slot: 421987654, sig,
    ...(kind === 'spoils' ? { demoCamp: { v: 1, winner: { viewer: true }, loot: { food: 12400, ore: 9800, gold: 7650 }, full: { food: 14000, ore: 9800, gold: 7650 }, backAt: 12089 } } : {}) };
  const inputs = { arrivals: arrivals.map((a, i) => ({ hostId: a.id, present: 1, faction: a.faction, unit: a.unit, troops: a.troops, fate: 1 + i % 5, troopsAfter: a.troops / 2, stance: a.posture, retreat: 0, tile: a.tile })) };
  const r = { p, q, bell, clash: { report, inputs }, keep: { tile: 30, holder: 3, contests: [{ from: bell - 2, to: bell, outcome: 'taken' }, { from: bell, outcome: 'running', contender: 1, progress: 41 }], captures: [{ bell, from: 3, to: 1 }] },
    ...(['won', 'turned', 'spoils', 'watch'].includes(kind) ? { verify: { result: 'match', args, outcome, steps, seed: { s: 4298765 }, builder: 'page' } } : kind === 'mismatch' ? { verify: { result: 'mismatch', args: null, outcome: null, steps, builder: 'page' }, playFailed: true } : {}) };
  const FS = { report: kind === 'error' ? { p, q, bell, error: 'HeraldUnavailable' } : kind === 'hidden' ? { p, q, bell, hidden: true } : kind === 'loading' ? { p, q, bell, loading: true } : r,
    season: { programVersion: 3 }, sample: kind === 'spoils', holdings: [], provinces: new Map(), conquest: { keeps: new Map([[`${p},${q}`, { holder: 3, contender: 1, progress: 41, requiredBells: 72 }]]) } };
  const mine = id => viewer && kind !== 'watch' && String(id) === '1';
  const ownerOf = id => identityOf(BigInt(id) * 7919n + 12345n);
  const markup = String(R.render(FS, mine, { whatIf: viewer, ownerOf, forecastOf: viewer ? () => ({ min: 10300, max: 11950 }) : null }));
  const body = document.getElementById('panel-body'), put = () => { body.innerHTML = markup; body.firstElementChild.dataset.rich = kind; body.querySelectorAll('details').forEach(d => { d.open = true; }); };
  globalThis.__reportKeep?.disconnect(); put();
  globalThis.__reportKeep = new MutationObserver(() => { if (body.firstElementChild?.dataset.rich !== kind) put(); }); globalThis.__reportKeep.observe(body, { childList: true });
}
function measure(min) {
  const body = document.getElementById('panel-body'), out = [], B = body.getBoundingClientRect(), box = [body, document.getElementById('panel')].find(e => /auto|scroll/.test(getComputedStyle(e).overflowY)) ?? body, say = e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 60);
  const rects = n => { const g = document.createRange(); g.selectNodeContents(n); return [...g.getClientRects()].filter(r => r.width > 1); };
  const hid = e => !!e.closest('.visually-hidden') || getComputedStyle(e).clip === 'rect(0px, 0px, 0px, 0px)';
  for (const e of new Set([body, box])) if (e.scrollWidth > e.clientWidth + 1) out.push(`the sheet scrolls sideways: ${e.scrollWidth} > ${e.clientWidth}`);
  const words = [], w = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) for (const r of rects(n)) { words.push([r, n]); if (r.left < B.left - 1 || r.right > B.right + 1) out.push(`out of the sheet: ${n.data.trim()} (${r.left | 0}..${r.right | 0} of ${B.left | 0}..${B.right | 0})`); }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${n.data.trim()} / ${m.data.trim()}`); });
  for (const e of body.querySelectorAll('*')) { const s = getComputedStyle(e); if (!hid(e) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth && s.overflowX !== 'visible' && e.textContent.trim()) out.push(`cut: ${e.className}: ${say(e)} (${e.scrollWidth} > ${e.clientWidth})`); }
  for (const e of body.querySelectorAll('.side-ba, .side-lost, .stamp-in, .report-x, .chip')) if (rects(e).some((r, i, all) => Math.abs((r.top + r.bottom) - (all[0].top + all[0].bottom)) > 20)) out.push(`broken over lines: ${e.className}: ${say(e)}`);
  // a word cut in two: the text's line boxes end inside a run of letters, digits or katakana
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), g = document.createRange();
  for (const n of new Set(words.map(x => x[1]))) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && s.segment !== 'もう一度' /* (a break between two phrases, もう｜一度, is no fault) */) { g.setStart(n, s.index); g.setEnd(n, s.index + s.segment.length); const ys = [...g.getClientRects()].filter(r => r.width > 1); if (ys.length > 1 && Math.abs(ys[0].top - ys.at(-1).top) > 4) out.push(`a word in two: "${s.segment}" in "${say(n.parentElement)}"`); }
  for (const k of body.querySelectorAll('a[href], button, summary')) {
    const r = k.getBoundingClientRect(); if (!r.width) continue; if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${r.width | 0} x ${r.height | 0}: ${say(k)}`);
    k.scrollIntoView({ block: 'center' }); const t = k.getBoundingClientRect(), at = document.elementFromPoint((t.left + t.right) / 2, (t.top + t.bottom) / 2); if (!k.contains(at)) out.push(`a key under ${at?.id || at?.className}: ${say(k)}`);
  }
  box.scrollTop = 0;
  return { out: [...new Set(out)], text: body.textContent };
}

// (the spectator's report stands in the side drawer on a wide window, the player's on the wide sheet over the map; on a phone
//  both are the one sheet)
for (const [name, width, height, min, file] of [['phone', 390, 844, 44, 'index'], ['small phone', 375, 667, 44, 'index'], ['drawer', 1440, 900, 24, 'spectate'], ['wide', 1440, 900, 24, 'index']]) for (const lang of ['en', 'ja']) {
  test(`${name}, ${lang}: every line of the report can be read, every key pressed`, async () => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(min === 44 ? { isMobile: true, hasTouch: true } : {}) });
    try {
      await ctx.addInitScript(init, lang);
      const page = await ctx.newPage(), errors = [], found = []; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.CSS_FILE) await page.route('**/frontier/conquest-hand.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
      await page.goto(`${srv.url}/frontier/${file}.html`);
      // (a row drawn before the page has read its world answers nothing yet: pressed again until the report stands)
      await page.waitForFunction(() => { if (document.getElementById('report-title')) return true; let b = document.querySelector('#panel-body [data-act="report-open"], [data-probe]'); if (!b) { b = document.createElement('button'); Object.assign(b.dataset, { act: 'report-open', probe: '1', p: '0', q: '0', bell: '39' }); document.body.append(b); } b.click(); return false; }, null, { polling: 500, timeout: 15_000 });
      const h = page.locator('[data-sheet-handle]');
      if (await h.isVisible()) { for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await h.click(); await page.waitForTimeout(400); }
      for (const kind of CASES) {
        await page.evaluate(paint, [kind, file === 'index']); await page.waitForTimeout(120);
        const m = await page.evaluate(measure, min);
        if (process.env.SHOTS) for (let i = 0; i < 5; i++) {
          const more = await page.evaluate(n => { const p = document.getElementById('panel-body'), b = [p, document.getElementById('panel')].find(e => /auto|scroll/.test(getComputedStyle(e).overflowY)) ?? p; b.scrollTop = n * (b.clientHeight - 40); return b.scrollTop + b.clientHeight < b.scrollHeight - 1; }, i);
          await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(' ', '-')}-${lang}-${kind}-${i}.png` }); if (!more) break;
        }
        found.push(...m.out.map(x => `${kind}: ${x}`));
      }
      assert.deepEqual(found, []);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
