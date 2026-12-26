// The practice screen is readable (p3-practice-phone-readability, 2026-12-25): the real pages on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). Every state of screens/practice.mjs — the seven
// scenes with their orders and their results (resolved by the page's own kernel), the recompute, the refusals and the "what
// if" of a report — stands on the practice page (practice.html) and over the map of the game page (index.html). Measured
// in the browser at 390 x 844 and 1440 x 900, in both languages: nothing is cut, runs out of its box or lies over other
// words, no word is broken over two lines, every key is large enough, and every line and key can be brought clear of the
// bars around it. Muted; nothing is sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   NO_CSS=1 (without the screen's rules in fx/fx.css: the faults they mend)
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

const SCENES = ['camp', 'defend', 'stance', 'retreat', 'fairshare', 'quota', 'rout'];
/** Each state and the parts that prove it is the one on the screen. */
const STATES = {
  ...Object.fromEntries(SCENES.map(s => [s, [`[data-scenario="${s}"][aria-pressed="true"]`, '.pr-empty']])),
  ...Object.fromEntries(SCENES.map(s => [`${s}-result`, [`[data-scenario="${s}"][aria-pressed="true"]`, '.pr-result .sides', '.pr-recheck']])),
  first: ['[data-first-battle]'], match: ['[data-practice-recheck="match"]'], mismatch: ['[data-practice-recheck="mismatch"]'], unchecked: ['[data-practice-recheck="unchecked"]'],
  'no-kernel': ['.pr-setup .notice.error'], refused: ['.pr-result > .notice.error'],
  whatif: ['[data-form="practice-whatif"]', '.pr-empty'], 'whatif-result': ['[data-form="practice-whatif"]', '.pr-changed'], 'whatif-none': ['.pr-setup > .muted'], 'whatif-refused': ['.pr-result > .notice.error'],
  // (the page's notices over the screen: the state is old, an error, both)
  stale: ['.pr-recheck'], error: ['.pr-recheck'], 'whatif-notices': ['[data-form="practice-whatif"]'],
};
/** Put one state in the page's store, in the shapes app.mjs writes, and draw it with every fold open. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), pr = await import('/frontier/screens/practice.mjs'), { loadKernel } = await import('/frontier/wasm.mjs');
  const k = globalThis.__kernel ??= await loadKernel(), seed = new Uint8Array(32).fill(7);
  const scene = state.replace(/-result$/, ''), st = pr.practiceState({ faction: 3, scenario: pr.SCENARIOS[scene] ? scene : 'camp' });
  // (the largest army the field takes, against the longest list of the enemy's stances)
  if (pr.SCENARIOS[st.scenario].controls.includes('troops')) st.troops = 29999;
  const run = () => { st.result = pr.runScenario(k, st, seed); if (!st.result.ok) throw new Error(st.result.why); };
  FS.report = null; FS.practiceError = null;
  if ((state.endsWith('-result') && !state.startsWith('whatif')) || state === 'stale' || state === 'error') run();
  if (state === 'first') { st.firstBattle = true; run(); }
  if (['match', 'mismatch', 'unchecked'].includes(state)) { run(); st.recheck = { result: state, digest: st.result.digest, recorded: st.result.digest, why: 'BadArgs' }; if (state === 'match') st.recheck = pr.recheckPractice(k, st.result); }
  if (state === 'no-kernel') FS.practiceError = 'WasmHashMismatch';
  if (state === 'refused') st.result = { ok: false, why: 'Refused' };
  if (state.startsWith('whatif')) {
    const real = pr.runScenario(k, { ...st, scenario: 'fairshare' }, seed), own = real.args.arrivals.filter(f => f.faction === 3).map(f => f.id), mine = id => state !== 'whatif-none' && own.includes(BigInt(id));
    st.whatif = { p: 2, q: 0, bell: 12345, args: real.args, outcome: real.outcome, mine, mineCount: state === 'whatif-none' ? 0 : own.length, result: null };
    if (state === 'whatif-result') st.whatif.result = pr.whatIf(k, st.whatif, mine, { stance: 3, retreat: null });
    if (state === 'whatif-refused') st.whatif.result = { ok: false, why: 'Refused' };
  }
  FS.practice = st; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  for (const d of document.querySelectorAll('#panel .practice details')) d.open = true;
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with the screen as drawn: keys under `min` px; words broken over two lines apart. */
function measure([min, state]) {
  // (each notice as the state has it, set in the same breath as the measure: the page writes them again on its own time)
  const notice = (id, on) => { const e = document.getElementById(id); e.hidden = !on; if (on) e.textContent = document.documentElement.lang === 'ja' ? '表示が 66 秒遅れています。最新の状態が必要な操作の前に再読み込みしてください。' : 'The display is 66 seconds behind. Reload before any action that needs the latest state.'; };
  notice('stale-banner', state === 'stale' || state === 'whatif-notices'); notice('error-line', state === 'error' || state === 'whatif-notices');
  const root = document.querySelector('#panel .practice'); if (!root) return null;   // (the page drew something else in between: put again)
  const box = document.getElementById('panel-body'), B = box.getBoundingClientRect(), out = [];
  const all = sel => [...root.querySelectorAll(sel)], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 50), hid = e => !!e.closest('.visually-hidden');
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of all('*')) if (!hid(e) && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent) || e.name}`);
  // (words that leave their own key, cell or card)
  for (const [r, n] of words) { const c = n.parentElement.closest('.scene, .pick, .btn, .side, td, th, .notice, .pr-empty, .doc-col')?.getBoundingClientRect(); if (c && (r.right > c.right + 1 || r.left < c.left - 1)) out.push(`out of its part: ${say(n.data)}`); }
  const keys = all('button, summary, label.pick, input[type="number"]').filter(k => k.getBoundingClientRect().width);
  for (const k of keys) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.textContent) || k.name;
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  for (const e of all('p, li, tr, h3, h4, dt, dd, summary, label, button, input[type="number"]').filter(x => x.getBoundingClientRect().width && !hid(x))) {
    // (clear at one scroll place is enough: a notice hangs over a part of the sheet, and the reader scrolls past it)
    let over = null;
    for (const back of [null, 24, 48, 72, 96, 120, 160, 200, 260, 320]) {
      if (back === null) e.scrollIntoView({ block: 'center' }); else { e.scrollIntoView({ block: 'start' }); (box.scrollHeight > box.clientHeight + 1 ? box : box.closest('#panel')).scrollTop -= back; }
      over = null;
      const q = e.getBoundingClientRect();
      for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) over = at?.id || at?.className || at?.tagName || 'nothing'; }
      if (!over) break;
    }
    if (over) out.push(`under ${over}: ${say(e.textContent) || e.name}`);
  }
  box.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent) || k.name, Math.round(r.width), Math.round(r.height)]; }), text: root.innerText };
}

describe('the practice screen', { concurrency: 8 }, () => {
for (const page_ of ['practice', 'index']) for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${page_}.html, ${name}, ${lang}: every state of the practice screen can be read, every key pressed`, async () => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.NO_CSS) await page.route('**/fx/fx.css*', r => r.fulfill({ contentType: 'text/css', body: '' }));
      await page.goto(`${NK.pageBase(port)}/frontier/${page_}.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      // (the practice page's sheet rests half open on a phone: opened whole, as a person does by its handle)
      if (page_ === 'practice') {
        const sheet = () => page.locator('#panel').getAttribute('data-sheet');
        if (phone) for (let i = 0; i < 4 && await sheet() !== 'full'; i++) { const was = await sheet(); await page.locator('[data-sheet-handle]').click(); await page.waitForFunction(w => document.getElementById('panel').dataset.sheet !== w, was, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500); }
        // the page's own way, once: a press on "try the clash" draws a result
        await page.locator('form[data-form="practice-run"] button[type="submit"]').click();
        await page.locator('.pr-result .sides').waitFor();
      }
      for (const [state, signs] of Object.entries(STATES)) {
        // (the page reads its records again on its own time and may draw them over the state: put again until it stands)
        const stands = async () => { for (const s of signs) if (!await page.locator(`#panel .practice ${s}`).count()) return s; return null; };
        let m = null, missing = null;
        for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, state); await page.waitForTimeout(i || state === 'camp' ? 400 : 60); missing = await stands(); if (!missing) m = await page.evaluate(measure, [min, state]); if (m && (missing = await stands())) m = null; }
        if (!m && SHOTS) await page.screenshot({ path: `${SHOTS}/${page_}-${name}-${lang}-${state}-MISSING.png` });
        assert.ok(m, `${state}: ${missing} is not on the screen`);
        log[state] = m; found.push(...m.out.map(x => `${state}: ${x}`)); broken.push(...m.broken.map(x => `${state}: ${x}`));
        if (SHOTS) {
          await page.waitForTimeout(100); await page.screenshot({ path: `${SHOTS}/${page_}-${name}-${lang}-${state}.png` });
        }
      }
      if (SHOTS) await writeFile(`${SHOTS}/${page_}-${name}-${lang}.json`, JSON.stringify({ found, broken, log }, null, 1));
      assert.deepEqual(found, []);
      assert.deepEqual(broken, []);
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
}
});
