#!/usr/bin/env node
// save-tabs-check (lane 6 of the launch work, 2026-12-29): the ways a War in progress was still lost, played on the built bundle in a real
// browser. Headless and muted; the pages sign with the keys they make themselves in this throw-away profile, as for every visitor.
//
//   node save-tabs-check.mjs --dir dist-war [--engine chromium|webkit] [--lang ja|en] [--phone] [--only clock,sent,tabs,asleep,old,other,full] [--shots DIR]
//
//   clock    the machine's clock is put back by 3 s and an order is given at once; the page is loaded again: the War goes on, with that order
//   sent     the page is loaded again while its first order is on its way: the next press is answered at once (Safari's engine: after 59 s)
//   tabs     the War is opened in a second tab and played on there; the first stands two turns longer and is closed: nothing of the second is lost.
//            … and the player comes back to the first tab: it loads the newer War by itself and says so; an order given there is kept as well
//   asleep   the first tab sleeps (no script of it runs) while the second is played, and wakes: nothing is lost, and it loads the newer War
//   old      the first tab is a page of before the marks, left open: it writes without looking, at every turn and as it is closed. The new page beside it
//            is not loaded into that older War, keeps every order, and says nothing of another game
//   other    another War is begun in the second tab: it is not written over, and the first tab says once that its own is no longer kept
//   full     the storage takes nothing more: the page says so once, in the page's language, and goes on
// Nothing leaves the static host, and no page error is allowed.
import * as pw from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: { dir: { type: 'string' }, engine: { type: 'string', default: 'chromium' }, lang: { type: 'string', default: 'ja' }, phone: { type: 'boolean', default: false }, only: { type: 'string' }, shots: { type: 'string' } } });
if (!opt.dir || !['chromium', 'webkit'].includes(opt.engine)) { console.error('save-tabs-check: --dir <built page>, --engine chromium|webkit'); process.exit(2); }
const JA = opt.lang === 'ja', WK = opt.engine === 'webkit', PARTS = (opt.only ?? 'clock,sent,tabs,asleep,old,other,full').split(','), fails = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
/** Before the page's first script: every sound off (WebKit has no --mute-audio: nothing is joined to the loudspeaker there), and the hands of this check. */
function before() {
  try { localStorage.setItem('ps-ffx:v1', '{"v":1,"muted":true}'); localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('wylls-bell:v1', '{"v":1,"on":false}'); } catch { /* no storage */ }
  const N = globalThis.AudioNode?.prototype, D = globalThis.AudioDestinationNode;
  if (N && D) { const c = N.connect; N.connect = function (to, ...a) { return to instanceof D ? to : c.call(this, to, ...a); }; }
  const M = globalThis.HTMLMediaElement?.prototype;
  if (M) { const play = M.play; M.play = function () { this.muted = true; return play.call(this); }; }
  const now = Date.now.bind(Date), set = Storage.prototype.setItem, get = Storage.prototype.getItem, SAVE = 'wylls-demo-save:war'; let own = null;
  globalThis.__hand = { back: 0, full: false, old: false }; Date.now = () => now() - globalThis.__hand.back;
  Storage.prototype.setItem = function (k, v) {
    if (globalThis.__hand.full && k.startsWith('wylls-demo-save')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    if (globalThis.__hand.old && k === SAVE) { own = v; v = v.replace(/"game":"[^"]*",/, ''); }
    return set.call(this, k, v);
  };
  Storage.prototype.getItem = function (k) { return globalThis.__hand.old && own !== null && k === SAVE ? own : get.call(this, k); };   // (it never looks: it sees its own)
}
const srv = await serveStatic({ dir: opt.dir, port: 0, prefix: '/wylls/' }), browser = await pw[opt.engine].launch(WK ? { headless: true } : muted({ headless: true }));

/** A new browser profile, its first page with a War joined (`joined` false: a nation chosen, no more). */
async function profile(seed, joined = true) {
  const context = await browser.newContext({ viewport: opt.phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2, ...(WK ? { userAgent: pw.devices['iPhone 14'].userAgent } : {}) } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.addInitScript(before);
  const problems = [], tab = async (q = '') => {
    const page = await context.newPage(); let loads = 0; page.on('pageerror', e => problems.push(e.message.slice(0, 200))); page.on('load', () => { loads++; });
    await page.route('**/*', r => { const u = r.request().url(); if (u.startsWith(srv.url) || !u.startsWith('http')) return r.continue(); problems.push(`request to ${u}`); return r.abort(); });
    await page.goto(`${srv.url}?lang=${opt.lang}${q}`);
    const world = (f, a) => page.evaluate(([f, a]) => globalThis.__wyllsDemo.world().then(w => new Function('w', 'a', `return (${f})(w, a)`)(w, a)), [f.toString(), a ?? null]);
    /** Joined, and the picker gone. */
    const ready = async () => { for (let i = 0; i < 300; i++) { if (await world(w => !!w.summary().me).catch(() => false)) return true; await sleep(100); } return false; };
    const press = async l => { if (opt.phone) await l.tap(); else await l.click(); };
    const choose = async nation => {
      const pick = page.locator('[data-act="pick-faction"]'); await pick.first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 30_000 }).catch(() => {});
      const up = page.locator('#demo-upright button').first(); if (await up.isVisible().catch(() => false)) { await press(up); await sleep(400); }
      await press(pick.nth(nation)); const go = page.locator('[data-stable="join-go"]:not([disabled])').first(); await go.waitFor({ state: 'visible', timeout: 30_000 }); await press(go);
    };
    const join = async nation => { await choose(nation); return ready(); };
    /** An order of the War that needs no village: two words to a neighbour (saved and made again as every order). */
    const order = () => page.evaluate(() => fetch('/gw/f/sample/pact', { method: 'POST', body: JSON.stringify({ op: 'say', to: 1, n: 0 }) }).then(r => r.status));
    const saved = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('wylls-demo-save:war') ?? 'null'); return s && { orders: s.events.filter(e => e.k === 'post').length, last: Math.max(-1, ...s.events.map(e => e.w)), sorted: s.events.every((e, i) => !i || e.w >= s.events[i - 1].w), world: s.world, w: s.w }; });
    const state = () => page.evaluate(() => globalThis.__wyllsDemo.save());
    const skip = () => page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
    const front = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }).catch(() => {});   // (headless pages are never hidden: only told)
    const notice = async re => { for (let i = 0; i < 60; i++) { const t = await page.evaluate(() => (document.getElementById('feed')?.innerText ?? '').replace(/\u2060/g, '')).catch(() => ''); if (re.test(t)) return t.replace(/\s+/g, ' ').trim(); await sleep(250); } return null; };
    return { page, world, ready, press, choose, join, order, saved, state, skip, front, notice, loads: () => loads, shot: async n => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${opt.engine}-${opt.lang}-${opt.phone ? 'phone' : 'desktop'}-${n}.png` }); } };
  };
  const A = await tab(`&seed=${seed}`); if (!joined) await A.choose(1); else { if (!await A.join(1)) throw new Error('not joined'); await sleep(2_500); }
  return { context, tab, A, problems, bare: `&seed=${seed}`, end: async what => { check(problems.length === 0, `${what}: no page error, nothing sent anywhere${problems.length ? `: ${problems.slice(0, 3).join(' | ')}` : ''}`); await context.close(); } };
}
const loadedAgain = async (T, n, ms = 15_000) => { const t = Date.now(); while (Date.now() - t < ms) { if (T.loads() > n) return Date.now() - t; await sleep(50); } return null; };

const runs = {
  async clock() {
    const P = await profile(71), { A } = P; await A.order();
    await A.page.evaluate(() => { globalThis.__hand.back = 3_000; }); await A.order(); const s = await A.saved();
    check(s.sorted, 'the clock put back by 3 s, an order at once: the save is in order');
    await A.page.reload(); await sleep(500); const joined = await A.ready(), st = await A.state();
    check(joined && st.restore === 'resume' && st.inputs >= s.orders, `… and the page loaded again goes on with the War (${st.restore}, ${st.inputs} of ${s.orders} orders)`); await P.end('clock');
  },
  async sent() {
    const P = await profile(77, false), { A } = P, sent = () => A.page.evaluate(() => Object.keys(localStorage).some(k => { try { return JSON.parse(localStorage.getItem(k))?.pending?.kind === 'Join'; } catch { return false; } }));
    for (let i = 0; i < 400 && !await sent(); i++) await sleep(5);
    await A.page.reload(); await A.page.waitForFunction(() => !!globalThis.__wyllsDemo && !document.getElementById('demo-cover'), null, { timeout: 60_000 }); await sleep(1_000);
    const go = A.page.locator('button:visible', { hasText: JA ? /村を築いて始める/ : /Found a village and begin/ }).first(), there = await A.world(w => !!w.summary().me);
    check(!there && await go.count() > 0, 'loaded again while the first order is on its way: the page offers to go on'); if (there) return P.end('sent');
    const t = Date.now(); await A.press(go); await A.ready(); let me = await A.world(w => !!w.summary().me); while (!me && Date.now() - t < 80_000) { await sleep(200); me = await A.world(w => !!w.summary().me); }
    const s = (Date.now() - t) / 1_000; check(me && s < 10, `… and the village stands ${s.toFixed(1)} s after the press`); await P.end('sent');
  },
  async tabs() {
    const P = await profile(72), { A } = P, B = await P.tab(P.bare); await B.ready(); await sleep(800); const was = (await B.saved()).orders;
    for (let i = 0; i < 3; i++) await B.order(); const s = await B.saved(); check(s.orders >= was + 3, `three orders in the second tab (${was} → ${s.orders})`);
    await A.skip(); await sleep(1_500); await A.skip(); await sleep(1_500); const t = await B.saved(); check(t.orders >= s.orders && t.last >= s.last, `the first tab stands two turns longer: they are still there (${t.orders})`);
    await B.page.close(); await A.skip(); await sleep(1_500);
    // the player is back at the first tab
    const n = A.loads(), older = await A.page.evaluate(() => globalThis.__wyllsDemo.save().inputs); await A.front(); const ms = await loadedAgain(A, n); check(ms !== null, `back at the first tab (${older} orders): it loads the newer War by itself (${ms} ms)`);
    await A.ready(); const words = JA ? /別のタブのゲームを開きました/ : /Opened the game from your other tab/, early = await A.page.evaluate(async re => { while (document.getElementById('demo-cover')) { if (new RegExp(re).test(document.getElementById('feed')?.innerText ?? '')) return true; await new Promise(r => setTimeout(r, 50)); } return false; }, words.source);
    const said = await A.notice(words); check(!!said && !early, `… says so, once the page can be seen (${said}${early ? ', under the cover' : ''})`); await A.shot('tabs-said');
    await sleep(800); const st = await A.state(); check(st.restore === 'resume' && st.inputs >= s.orders, `… with every order given in the second (${st.restore}, ${st.inputs} of ${s.orders})`);
    await A.order(); await A.page.reload(); await A.ready(); const u = await A.state(); check(u.restore === 'resume' && u.inputs >= s.orders + 1, `… and an order given there is kept (${u.inputs})`); check(!u.tab, '… loaded again by the player, it says nothing of a tab'); await A.shot('tabs'); await P.end('tabs');
  },
  async asleep() {
    const P = await profile(73), { A } = P; await A.order(); const B = await P.tab(P.bare); await B.ready(); await sleep(500);
    // (a page that does nothing but work for five seconds, as one that sleeps: other pages' writes reach it only afterwards; then its own next read, in the same moment)
    const n = A.loads(), woke = A.page.evaluate(() => { const t = performance.now(); while (performance.now() - t < 5_000); globalThis.__wyllsDemo.skip(12_000); document.dispatchEvent(new Event('visibilitychange')); return Promise.all([fetch('/h/season'), fetch('/gw/f/sample/pact', { method: 'POST', body: JSON.stringify({ op: 'say', to: 2, n: 1 }) })]).then(() => true); }).catch(() => null);
    await sleep(500); for (let i = 0; i < 3; i++) await B.order(); const s = await B.saved(); await woke; await sleep(100); const t = await B.saved();
    check(t.orders >= s.orders && t.last >= s.last, `the first tab wakes while the second was played: nothing is written over (${s.orders} → ${t.orders} orders)`);
    const ms = await loadedAgain(A, n); check(ms !== null, `… and it loads the newer War (${ms} ms)`); await A.ready(); await sleep(500); check((await A.state()).inputs >= s.orders, `… with every order (${(await A.state()).inputs} of ${s.orders})`); await P.end('asleep');
  },
  async old() {
    const P = await profile(78), { A } = P, raw = T => T.page.evaluate(() => { const s = JSON.parse(localStorage['wylls-demo-save:war']); return { mark: 'game' in s, orders: s.events.filter(e => e.k === 'post').length }; });
    await A.page.evaluate(() => { globalThis.__hand.old = true; }); await A.order(); check(!(await raw(A)).mark, 'the first tab writes as a page of before the marks');
    const B = await P.tab(P.bare); await B.ready(); await sleep(800); const was = (await raw(B)).orders; for (let i = 0; i < 3; i++) await B.order(); const s = await raw(B); check(s.mark && s.orders >= was + 3, `the new page beside it goes on with that War (${was} → ${s.orders} orders)`);
    const n = B.loads(); let w = s.orders;
    for (const [what, f] of [['stands a turn longer', () => A.skip()], ['is given an order', () => A.order()], ['is closed', async () => { await A.page.goto('about:blank'); await A.page.close(); }]]) {
      await f(); let over = await raw(B); for (let i = 0; i < 60 && over.mark; i++) { await sleep(250); over = await raw(B); }   // (a page in the back takes its time, in Safari's engine above all)
      check(!over.mark, `the older page ${what}: it wrote its own over it (${over.orders} orders)`);
      await B.front(); await B.page.keyboard.press('Shift'); await sleep(300); await B.order(); w++; const t = await raw(B); check(t.mark && t.orders >= w && B.loads() === n, `… the player presses and gives an order in the new one: everything is there again, and it was not loaded again (${t.orders} of ${w})`);
    }
    check((await B.state()).on && !/別のタブ|another tab|other tab/.test(await B.page.evaluate(() => document.getElementById('feed')?.innerText ?? '')), '… and nothing is said of another game');
    await B.page.reload(); await B.ready(); const st = await B.state(); check(st.restore === 'resume' && st.inputs >= w, `loaded again: the War goes on with every order (${st.restore}, ${st.inputs} of ${w})`); await P.end('old');
  },
  async other() {
    const P = await profile(74), { A } = P; await A.order(); const B = await P.tab('&seed=75'); await B.join(2); await sleep(1_500); await B.order(); const s = await B.saved();
    await A.skip(); await sleep(1_500); const t = await B.saved(); check(t?.world === s.world && t.orders >= s.orders, `another War begun in the second tab: the first writes nothing over it (${String(t?.world).slice(-4)}, ${t?.orders} orders)`);
    await A.front(); const said = await A.notice(JA ? /別のタブで新しいゲームが始まりました/ : /new game was started in another tab/); check(!!said, `back at the first tab: it says that its own is no longer kept (${said})`); await A.shot('other');
    check((await B.saved()).world === s.world, '… and still the newer one is what is kept'); await P.end('other');
  },
  async full() {
    const P = await profile(76), { A } = P; await A.page.evaluate(() => { globalThis.__hand.full = true; }); await A.order();
    const said = await A.notice(JA ? /保存できません/ : /can't be saved/); check(!!said, `the storage takes nothing more: the page says so (${said})`); await A.shot('full');
    const count = await A.page.evaluate(() => [...document.querySelectorAll('#feed [data-key]')].filter(e => /保存できません|can't be saved/.test(e.textContent)).length); await A.skip(); await A.order(); await sleep(2_500);
    const again = await A.page.evaluate(() => [...document.querySelectorAll('#feed [data-key]')].filter(e => /保存できません|can't be saved/.test(e.textContent)).length); check(count === 1 && again <= 1, `… once (${count}, a turn later ${again}), and the War goes on`); await P.end('full');
  },
};
try { for (const k of PARTS) { try { await runs[k](); } catch (e) { check(false, `${k}: ${e.message.split('\n')[0]}`); } } } finally { await browser.close(); await srv.close?.(); }
console.log(fails.length ? `${fails.length} FAIL (${opt.engine} ${opt.lang} ${opt.phone ? 'phone' : 'desktop'})` : `all green (${opt.engine} ${opt.lang} ${opt.phone ? 'phone' : 'desktop'})`); process.exit(fails.length ? 1 : 0);
