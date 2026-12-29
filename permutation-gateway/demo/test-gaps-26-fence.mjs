#!/usr/bin/env node
// test-gaps-26 (#411 fix-cover-keyboard, verify-pr411): the load cover's KEYBOARD FENCE (src/loadcover.mjs coverFence),
// with the build's cover HELD up in a real browser — every check judged every run, no timing.
//
// What PR CI did not see: smoke-cover-keys.mjs presses its keys while the cover happens to stand (a key after the lift is
// skipped, only Tab / Shift+Tab / Enter / Space must be judged once in 3 loads); its K5 accepts the body as the focus after
// the cover (so a fence that never gives the focus back passes) and counts a part as "still hidden" only when it has BOTH
// aria-hidden and aria-busy (so a release that leaves aria-hidden on passes); nothing checks that the browser's own
// shortcuts keep their default, that the page's own aria-hidden written meanwhile survives the release, that a part the
// page adds under the cover is hidden too, what the accessibility tree exposes, or the fence's own 9 s latest time (a page
// whose bundle never runs). Here the cover is held (its watcher sees `data-watched`, the CSS 9 s animation is off, and the
// two 9 s timers — the inline script's removal and the fence's release — are kept by the harness and fired by it), then:
//
//   F1 under the held cover the fence is on and the focus is on the cover (role=status)
//   F2 the accessibility tree (CDP Accessibility.getFullAXTree) exposes no interactive or focusable node but the cover
//   F3 22 keys (Tab ×3, Shift+Tab, Enter, Space, the 4 arrows, Escape, Home/End/PageUp/PageDown, = - + M H Backspace…), each
//      judged: focus stays on the cover, 0 keydown/keyup/click/focusin reach the page's document listeners, its default is
//      prevented, nothing opens or is chosen, the drawer, the camera and the scroll stay
//   F4 the browser's own shortcuts (Ctrl+F, ⌘F, Alt+←, Ctrl+=, F12; real presses and synthetic events) are NOT
//      default-prevented, and still never reach the page's listeners; a plain key synthetic event is prevented
//   F5 a script's focus() / click() on a control under the cover: the focus goes back to the cover, nothing opens
//   F6 a part the page adds under the cover is aria-hidden + aria-busy; a part whose aria-hidden the page writes meanwhile
//   F7 the latest time (the two kept 9 s timers fired, as when the bundle never lifts the cover): the cover goes, the
//      fence is off, aria-hidden / aria-busy are taken back (the added part has neither), the page's own aria-hidden stays,
//      the top-level aria attributes are a no-cover load's (control: the same build with the cover's div taken out), the
//      focus is on the control the script focused under the cover, keys reach the page, Tab focuses a control, and the
//      accessibility tree has interactive nodes again
//   F8 (390x844 EN, 1440x900 JA) the bundle never runs (app.bundle.mjs refused): at 1.5 s the fence holds (focus, Tab,
//      AX), and by the real 9 s latest time the cover is gone, nothing is aria-busy and the top-level aria attributes and
//      the AX interactive count are a no-cover, no-bundle load's
//   every run: nothing signed but the load-time Ed25519 preflight, no private key, no request off the site, no non-GET,
//   no page / console error.
//
// The bundle is opened at the real Pages host name (dist-pages routed in the browser: no server, no socket). Muted.
//   node test-gaps-26-fence.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--parallel 2]
//                               [--view 375x667,390x844,667x375,1440x900] [--lang en,ja] [--no-f8]
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, parallel: { type: 'string', default: '2' },
  view: { type: 'string', default: '375x667,390x844,667x375,1440x900' }, lang: { type: 'string', default: 'en,ja' }, 'no-f8': { type: 'boolean', default: false },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const HOLD_MS = 20_000;
// the keys under the cover (Playwright names); the page's own bindings among them: Escape, Enter, Space, the arrows and
// = - + (map pan / zoom), M, H
export const KEYS = ['Tab', 'Tab', 'Shift+Tab', 'Enter', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Home', 'End',
  'PageDown', 'PageUp', 'Equal', 'Minus', 'Shift+Equal', 'KeyM', 'KeyH', 'Backspace', 'Tab', 'Enter'];
// the browser's own shortcuts: the fence must leave their default (real presses that do nothing harmful headless)
export const SHORTCUTS = ['Control+KeyF', 'Meta+KeyF', 'Alt+ArrowLeft', 'Control+Equal', 'F12'];

// ------------------------------------------------------------------ the bundle at origin + prefix (smoke.mjs routedHost)
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
// `noCover`: the game page without the cover's div (its two inline scripts then find no cover and do nothing);
// `noBundle`: app.bundle.mjs refused (404), as a page whose script never runs
function router(offsite, { noCover = false, noBundle = false } = {}) {
  return async r => {
    const u = new URL(r.request().url());
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
    if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
    if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
    if (noBundle && rel === 'frontier/app.bundle.mjs') return r.fulfill({ status: 404, contentType: 'text/plain', body: 'refused by test-gaps-26' });
    const full = rel === null ? null : await file(rel);
    if (!full) return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    let body = await readFile(full);
    if (noCover && rel === 'frontier/index.html') {
      const s = body.toString('utf8'), t = s.replace(/<div id="demo-cover"[\s\S]*?<\/p><\/div>/, '');
      if (t === s) throw new Error('no cover div to take out of frontier/index.html');
      body = Buffer.from(t);
    }
    return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body });
  };
}
// signatures: the load-time Ed25519 test (seed 0x07, fixed text) counted apart from every other (smoke.mjs, test-gaps-25)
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
// what reaches the page: its own document listeners (bubble, as the page registers them), and — registered before the
// fence's own, so it sees every key — the window capture phase, to read each key's defaultPrevented after its dispatch
function probe() {
  const P = globalThis.__tg26p = { doc: { keydown: 0, keyup: 0, keypress: 0, click: 0, focusin: 0 }, last: null };
  for (const t of Object.keys(P.doc)) document.addEventListener(t, () => P.doc[t]++);
  addEventListener('keydown', e => { P.last = e; }, true);
}
// hold the build's cover: its watcher sees `data-watched` and leaves it; the CSS 9 s animation is off; the inline script's
// 9 s removal and the fence's 9 s release are KEPT (not scheduled) — the harness fires them, in their order, as the latest time
function holdCover() {
  const H = globalThis.__tg26 = { held: false, timers: [] };
  const st = globalThis.setTimeout;
  globalThis.setTimeout = function (f, ms, ...a) {
    if (ms === 9000 && typeof f === 'function') {
      const s = String(f), kind = /takeRecords/.test(s) ? 'fence' : /demo-cover/.test(s) ? 'cover' : null;
      if (kind) { H.timers.push({ kind, f }); return 0; }
    }
    return st.call(this, f, ms, ...a);
  };
  const hold = c => { if (H.held || !c) return; H.held = true; c.dataset.watched = '1'; c.style.animation = 'none'; };
  new MutationObserver((_, ob) => { const c = document.getElementById('demo-cover'); if (c) { hold(c); ob.disconnect(); } }).observe(document, { childList: true, subtree: true });
  H.fire = () => { const kinds = H.timers.map(t => t.kind); for (const t of H.timers.splice(0)) t.f(); return kinds; };
}

// in the page: what the fence may not change, and where the focus is
const STATE = () => {
  const c = document.getElementById('demo-cover'), a = document.activeElement, P = globalThis.__tg26p, FS = globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS;
  const open = id => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; };
  const cam = globalThis.__wyllsMap?.cam?.drawn, panel = document.getElementById('panel');
  return {
    cover: !!c, inCover: !!c && (a === c || c.contains(a)), active: a ? (a.id || a.dataset?.f || a.tagName) : null, doc: { ...P.doc },
    pressed: document.querySelectorAll('[aria-pressed="true"],[aria-expanded="true"],[aria-selected="true"]').length,
    faction: FS?.joinDraft?.faction ?? null, drawer: document.body.dataset.drawer ?? '', panelKind: panel?.dataset.kind ?? '',
    rel: open('demo-rel-panel'), trav: open('demo-trav-panel'), cam: cam ? [Math.round(cam.x), Math.round(cam.y), cam.zoom.toFixed(4)].join() : null,
    scroll: [scrollX, scrollY, panel?.scrollTop ?? 0, document.scrollingElement?.scrollTop ?? 0].join(), url: location.href,
    fence: globalThis.__wyllsCoverFence ? globalThis.__wyllsCoverFence.on : null, role: c?.getAttribute('role') ?? null,
  };
};
// the top-level parts' aria-hidden / aria-busy (the cover and the harness's own part left out)
const TOPARIA = () => Object.fromEntries([...document.body.children].filter(e => e.id !== 'demo-cover' && e.id !== 'tg26-late' && !/^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(e.tagName))
  .map((e, i) => [`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : `:${i}`}`, `${e.getAttribute('aria-hidden') ?? '-'}/${e.getAttribute('aria-busy') ?? '-'}`]));
// the travelers' own buttons (map markers in #demo-travelers, the list and its panel) come and go with the clock — who is on
// the road, and whether their marker is on screen: left out of the AX comparison (CI's first run: "Odo, grain dealer")
const TRAVNAMES = () => [...document.querySelectorAll('#demo-travelers button, #demo-trav-list button, #demo-trav-panel button')].map(b => (b.getAttribute('aria-label') || b.textContent || '').trim());
const INTERACTIVE = new Set(['button', 'link', 'textbox', 'searchbox', 'checkbox', 'radio', 'combobox', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'slider', 'switch', 'listbox', 'option', 'spinbutton', 'treeitem']);
async function axInteractive(cdp) {
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const live = nodes.filter(n => !n.ignored);
  const hits = live.filter(n => {
    const role = n.role?.value ?? '';
    if (role === 'RootWebArea' || role === 'status') return false;
    return INTERACTIVE.has(role) || (n.properties ?? []).some(p => p.name === 'focusable' && p.value?.value === true);
  });
  const all = hits.map(n => `${n.role?.value}:${String(n.name?.value ?? '')}`);
  return { n: hits.length, all, names: all.slice(0, 5).map(x => x.slice(0, 28)), status: live.some(n => n.role?.value === 'status') };
}
const settle = page => page.evaluate(async () => { // 20 painted frames with the same layout
  const key = () => ['#demo-trav-list', '#demo-rel-btn', '#demo-camps > .demo-camp', '#panel [data-act="pick-faction"]'].map(s => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return '-'; const r = e.getBoundingClientRect(); return `${r.left | 0},${r.top | 0}`; }).join('|') + JSON.stringify(globalThis.__wyllsMap?.cam?.drawn ?? null);
  let k = key(), n = 0; const t0 = performance.now();
  while (n < 20 && performance.now() - t0 < 6000) { await new Promise(r => requestAnimationFrame(r)); const k2 = key(); n = k2 === k ? n + 1 : 0; k = k2; }
});
const READY = () => {
  const FS = globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS, cam = globalThis.__wyllsMap?.cam;
  return !!FS?.playReady && !!document.querySelector('#panel [data-act="pick-faction"]') && !!cam?.drawn && !cam.moving && !globalThis.__wyllsMap?.reachFly;
};
const frames = (page, n = 3) => page.evaluate(async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); }, n);

function newChecker(name) {
  const lines = [], fails = [];
  let oks = 0;
  const check = (ok, what) => { lines.push(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what}`); if (ok) oks++; else fails.push(`[${name}] ${what}`); return ok; };
  const say = what => lines.push(`     [${name}] ${what}`);
  return { lines, fails, check, say, get oks() { return oks; } };
}
async function newContext(browser, { lang, w, h, touch }) {
  const view = touch ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: h } };
  return browser.newContext({ ...view, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
}
function watch(page, problems) {
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  // (the host's audio device, not the page: a Mac with no output device logs this from the music bed's AudioContext)
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
}

/** The control: the same build with no cover — its top-level aria attributes and AX interactive count once it rests. */
async function control(browser, v, { noBundle = false } = {}) {
  const context = await newContext(browser, v);
  const offsite = [];
  await context.route('**/*', router(offsite, { noCover: true, noBundle }));
  await context.addInitScript(probe);
  const page = await context.newPage();
  await page.goto(`${o}${pre}frontier/index.html?lang=${v.lang}`, { waitUntil: 'domcontentloaded' });
  if (noBundle) await sleep(1500); else { await page.waitForFunction(READY, null, { timeout: HOLD_MS, polling: 100 }).catch(() => {}); await settle(page); await sleep(500); }
  const cdp = await context.newCDPSession(page);
  const out = { aria: await page.evaluate(TOPARIA), ax: await axInteractive(cdp), trav: await page.evaluate(TRAVNAMES), offsite: offsite.length, cover: await page.evaluate(() => !!document.getElementById('demo-cover')) };
  await context.close();
  return out;
}

/** F1–F7: one view, the cover held. */
async function run(browser, v) {
  const { name, lang } = v, C = newChecker(name), { check, say } = C;
  const ctl = await control(browser, v);
  check(!ctl.cover && ctl.ax.n > 0, `control: the build with the cover's div taken out has no cover and ${ctl.ax.n} interactive AX nodes`);
  const context = await newContext(browser, v);
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  await context.addInitScript(probe);
  await context.addInitScript(holdCover);
  const page = await context.newPage();
  watch(page, problems);
  try {
    await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`, { waitUntil: 'domcontentloaded' });
    const ready = await page.waitForFunction(READY, null, { timeout: HOLD_MS, polling: 100 }).then(() => true, () => false);
    check(ready, 'under the held cover the page reads its record, shows the nation picker and its camera comes to rest');
    await settle(page);
    const cdp = await context.newCDPSession(page);
    // ---- F1
    const s0 = await page.evaluate(STATE);
    const timers = await page.evaluate(() => globalThis.__tg26.timers.map(t => t.kind));
    check(s0.cover && s0.fence === true, `F1 the cover stands and the fence is on (${s0.cover}, ${s0.fence})`);
    check(s0.inCover && s0.role === 'status', `F1 the focus is on the cover, role=status (${s0.active}, ${s0.role})`);
    check(JSON.stringify(timers) === '["cover","fence"]', `F1 the two 9 s latest-time timers are the inline removal and the fence's release, kept by the harness (${timers})`);
    const hid = await page.evaluate(TOPARIA);
    const marked = Object.entries(hid), bad = marked.filter(([, a]) => a !== 'true/true');
    check(marked.length > 0 && bad.length === 0, `F1 every top-level part beside the cover is aria-hidden + aria-busy (${marked.length - bad.length}/${marked.length}${bad.length ? `; not: ${bad.map(([k, a]) => `${k}=${a}`).join(' ')}` : ''})`);
    // ---- F2
    const ax0 = await axInteractive(cdp);
    check(ax0.n === 0 && ax0.status, `F2 the accessibility tree exposes no interactive / focusable node under the cover, only its status (${ax0.n}${ax0.n ? `: ${ax0.names.join(', ')}` : ''})`);
    // ---- F3: every key, judged
    let prev = s0;
    const pass = [], miss = [];
    for (const k of KEYS) {
      await page.keyboard.press(k);
      await frames(page, 2);
      const s = await page.evaluate(STATE), dp = await page.evaluate(() => globalThis.__tg26p.last?.defaultPrevented ?? null);
      const same = ['doc', 'pressed', 'faction', 'drawer', 'panelKind', 'rel', 'trav', 'cam', 'scroll', 'url'].filter(f => JSON.stringify(s[f]) !== JSON.stringify(prev[f]));
      const ok = s.cover && s.inCover && same.length === 0 && dp === true;
      (ok ? pass : miss).push(ok ? k : `${k}(${s.cover ? '' : 'cover gone '}${s.inCover ? '' : `focus ${s.active} `}${same.map(f => `${f} ${JSON.stringify(prev[f])}→${JSON.stringify(s[f])}`).join(' ')}${dp === true ? '' : ` defaultPrevented ${dp}`})`);
      prev = s;
    }
    await sleep(400); // (a map pan or zoom animates: read the camera once more)
    const s1 = await page.evaluate(STATE);
    check(miss.length === 0, `F3 ${KEYS.length} keys under the cover, each judged: the focus stayed on it, nothing reached the page, its default prevented, nothing changed (${pass.length}/${KEYS.length}${miss.length ? `; ${miss.slice(0, 4).join(' | ')}` : ''})`);
    check(s1.cam === s0.cam && s1.drawer === s0.drawer && s1.faction === s0.faction && JSON.stringify(s1.doc) === JSON.stringify(s0.doc), `F3 after the keys the camera, the drawer and the draft are as before (${s0.cam} → ${s1.cam}), the page counted ${JSON.stringify(s1.doc)}`);
    // ---- F4: the browser's shortcuts keep their default (and still reach no page listener)
    const sc = [];
    for (const k of SHORTCUTS) {
      await page.keyboard.press(k);
      await frames(page, 1);
      const r = await page.evaluate(() => ({ dp: globalThis.__tg26p.last?.defaultPrevented ?? null, key: globalThis.__tg26p.last?.key ?? null }));
      sc.push([k, r.dp, r.key]);
    }
    const s2 = await page.evaluate(STATE);
    check(sc.every(([, dp]) => dp === false), `F4 real presses of the browser's shortcuts are not default-prevented (${sc.map(([k, dp]) => `${k}:${dp}`).join(' ')})`);
    const syn = await page.evaluate(() => {
      const c = document.getElementById('demo-cover');
      const fire = init => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); c.dispatchEvent(e); return e.defaultPrevented; };
      return { short: [{ key: 'f', ctrlKey: true }, { key: 'f', metaKey: true }, { key: 'ArrowLeft', altKey: true }, { key: 'r', ctrlKey: true }, { key: 'F5' }, { key: 'F12' }].map(fire),
        plain: [{ key: 'Tab' }, { key: 'Enter' }, { key: ' ' }, { key: 'F' }, { key: 'ArrowDown' }, { key: 'Fn' }].map(fire) };
    });
    check(syn.short.every(p => p === false) && syn.plain.every(p => p === true), `F4 synthetic keydowns: Ctrl+F ⌘F Alt+← Ctrl+R F5 F12 keep their default (${syn.short}), Tab Enter Space "F" ↓ "Fn" are prevented (${syn.plain})`);
    check(JSON.stringify(s2.doc) === JSON.stringify(s0.doc) && s2.inCover && s2.url === s0.url, `F4 no shortcut reached the page's listeners, the focus stayed on the cover (${JSON.stringify(s2.doc)}, ${s2.active})`);
    // ---- F5: a script's focus() / click() under the cover
    const tgt = await page.evaluate(() => {
      const shown = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && (r => r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight)(e.getBoundingClientRect());
      const t = [document.getElementById('demo-rel-btn'), ...document.querySelectorAll('#panel [data-act="pick-faction"]')].find(shown);
      if (!t) return null;
      t.setAttribute('data-tg26', 'target');
      t.focus(); const kept = document.activeElement === document.getElementById('demo-cover'); t.click();
      return { id: t.id || `pick-faction ${t.dataset.f}`, kept };
    });
    const s3 = await page.evaluate(STATE);
    check(!!tgt, `F5 a control under the cover to focus (${tgt?.id})`);
    check(!!tgt?.kept && s3.inCover, `F5 a script's focus() on ${tgt?.id} under the cover: the focus went back to the cover (${s3.active})`);
    check(s3.doc.click === s0.doc.click && !s3.rel && !s3.trav && s3.faction === s0.faction && s3.pressed === s0.pressed, `F5 its click() reached nothing (clicks ${s3.doc.click}, Relations ${s3.rel}, draft ${s3.faction})`);
    // ---- F6: a part the page adds, and a part whose aria-hidden the page writes, while the cover stands
    const own = await page.evaluate(() => {
      const late = document.createElement('div'); late.id = 'tg26-late'; late.textContent = 'added under the cover'; document.body.append(late);
      const part = [...document.body.children].find(e => e.id && e.id !== 'demo-cover' && e.id !== 'tg26-late' && e.getAttribute('aria-busy') === 'true' && e.getAttribute('aria-hidden') === 'true');
      part?.setAttribute('aria-hidden', 'true'); // the page's own, written meanwhile (same value: still the page's)
      return part?.id ?? null;
    });
    await frames(page, 2);
    const late = await page.evaluate(() => { const e = document.getElementById('tg26-late'); return `${e.getAttribute('aria-hidden')}/${e.getAttribute('aria-busy')}`; });
    check(late === 'true/true', `F6 a part the page adds under the cover is aria-hidden + aria-busy too (${late})`);
    check(!!own, `F6 the page writes its own aria-hidden on #${own} while the cover stands`);
    // ---- F7: the latest time
    const kinds = await page.evaluate(() => globalThis.__tg26.fire());
    await frames(page, 3); await sleep(150);
    const s4 = await page.evaluate(STATE);
    const after = await page.evaluate(TOPARIA);
    const left = await page.evaluate(own => ({
      late: (e => `${e?.getAttribute('aria-hidden') ?? '-'}/${e?.getAttribute('aria-busy') ?? '-'}`)(document.getElementById('tg26-late')),
      own: (e => `${e?.getAttribute('aria-hidden') ?? '-'}/${e?.getAttribute('aria-busy') ?? '-'}`)(own ? document.getElementById(own) : null),
      busy: document.querySelectorAll('[aria-busy]').length,
      target: (t => t ? (document.activeElement === t) : null)(document.querySelector('[data-tg26="target"]')),
      // (where the focus is at this very moment: the join panel is drawn anew 0.1–0.3 s after the cover has gone and its button goes with the focus on it. `s4`,
      //  read a moment earlier, could still name the button that is looked for here in vain: red by chance, main's page too — 2026-12-30)
      active: (a => a ? (a.id || a.dataset?.f || a.tagName) : null)(document.activeElement),
      targetShown: (t => !!t && !t.hidden && t.getClientRects().length > 0 && getComputedStyle(t).visibility !== 'hidden')(document.querySelector('[data-tg26="target"]')),
      up: (u => !!u && getComputedStyle(u).display !== 'none')(document.getElementById('demo-upright')), onGo: !!document.activeElement?.closest?.('#demo-upright [data-du="go"]'),
    }), own);
    check(JSON.stringify(kinds) === '["cover","fence"]' && !s4.cover && s4.fence === false, `F7 at the latest time (both 9 s timers fired) the cover is gone and the fence is off (${kinds}; cover ${s4.cover}, fence ${s4.fence})`);
    check(left.late === '-/-', `F7 the part added under the cover is neither aria-hidden nor aria-busy after it (${left.late})`);
    check(left.own === 'true/-', `F7 the page's own aria-hidden written meanwhile stays, the fence's aria-busy goes (#${own} ${left.own})`);
    check(left.busy === 0, `F7 nothing in the page is aria-busy after the cover (${left.busy})`);
    const ctlA = { ...ctl.aria }, aftA = { ...after };
    if (own) { delete ctlA[`div#${own}`]; delete aftA[`div#${own}`]; for (const k of Object.keys(aftA)) if (k.endsWith(`#${own}`)) { delete aftA[k]; delete ctlA[k]; } }
    const diff = [...new Set([...Object.keys(ctlA), ...Object.keys(aftA)])].filter(k => ctlA[k] !== aftA[k]);
    check(diff.length === 0, `F7 the top-level aria attributes are a no-cover load's (${Object.keys(aftA).length} parts${diff.length ? `; differ: ${diff.map(k => `${k} ${aftA[k] ?? 'absent'} vs ${ctlA[k] ?? 'absent'}`).join(' ')}` : ''})`);
    // (#458 a11y-audit A11Y-1: sideways the upright notice — a modal dialog over the page, under the cover only — stands when
    //  the cover goes and takes the focus on its one button, phonelayout.mjs uprightFence; what the script focused lies
    //  under it. fix-458: CI's 667x375 run)
    if (left.up) check(left.onGo, `F7 the upright notice stands: the focus is on "Continue sideways anyway", not under it (${s4.active})`);
    else if (left.targetShown) check(left.target === true, `F7 the focus went to the control the script focused under the cover (${tgt?.id}; now ${s4.active})`);
    else check(left.active === 'BODY', `F7 the control focused under the cover is hidden now: the focus is on the body (${left.active})`);
    const ax1 = await axInteractive(cdp);
    check(ax1.n > 0, `F7 the accessibility tree has interactive nodes again (${ax1.n}; a no-cover load ${ctl.ax.n})`);
    // (the page takes its own aria-hidden back: then every control a no-cover load exposes is exposed again, travelers aside)
    await page.evaluate(own => own && document.getElementById(own)?.removeAttribute('aria-hidden'), own);
    await sleep(300);
    const ax2 = await axInteractive(cdp), trav = new Set([...ctl.trav, ...await page.evaluate(TRAVNAMES)]);
    const gone = ctl.ax.all.filter(x => !ax2.all.includes(x) && !trav.has(x.slice(x.indexOf(':') + 1).trim()));
    check(gone.length === 0, `F7 every control a no-cover load exposes to assistive tech is exposed again (${ax2.n} vs ${ctl.ax.n}${gone.length ? `; missing: ${gone.slice(0, 6).join(', ')}` : ''})`);
    const k0 = s4.doc.keydown;
    await page.keyboard.press('KeyX');
    const s5 = await page.evaluate(STATE);
    check(s5.doc.keydown === k0 + 1, `F7 a key reaches the page again (keydowns ${k0} → ${s5.doc.keydown})`);
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Tab');
    const s6 = await page.evaluate(STATE);
    check(s6.active && s6.active !== 'BODY', `F7 Tab focuses a page control again (${s6.active})`);
    const sg = await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight, globalThis.__smokeOtherKeys]);
    check(sg[0] === 0 && sg[1] <= 1, `nothing signed but the load-time preflight (other ${sg[0]}, preflight ${sg[1]})`);
    check(sg[2].length === 0, `no private key but the fixed sample seeds (${sg[2].join(', ') || 'none'})`);
  } catch (e) {
    check(false, `harness: ${e.message.split('\n')[0]}`);
  }
  check(offsite.length === 0 && ctl.offsite === 0, `no request off the site, no non-GET (${offsite.length + ctl.offsite})`);
  check(problems.length === 0, `no console / page errors ${[...new Set(problems)].slice(0, 4).join(' | ')}`);
  await context.close();
  return C;
}

/** F8: the bundle never runs — the inline cover script and the fence alone, on the real clock. */
async function runNoBundle(browser, v) {
  const { lang } = v, C = newChecker(`${v.name} no bundle`), { check } = C;
  const ctl = await control(browser, v, { noBundle: true });
  const context = await newContext(browser, v);
  const offsite = [];
  await context.route('**/*', router(offsite, { noBundle: true }));
  await context.addInitScript(probe);
  const page = await context.newPage();
  const t0 = Date.now();
  try {
    await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`, { waitUntil: 'domcontentloaded' });
    await sleep(Math.max(0, 1500 - (Date.now() - t0)));
    const cdp = await context.newCDPSession(page);
    const s0 = await page.evaluate(STATE);
    check(s0.cover && s0.fence === true && s0.inCover, `F8 at 1.5 s with no bundle the cover stands, the fence is on, the focus is on the cover (${s0.cover}, ${s0.fence}, ${s0.active})`);
    for (const k of ['Tab', 'Tab', 'Enter', 'Space']) await page.keyboard.press(k);
    const s1 = await page.evaluate(STATE);
    check(s1.inCover && s1.doc.keydown === 0 && s1.doc.click === 0, `F8 Tab, Enter, Space reach nothing (${s1.active}, keydowns ${s1.doc.keydown}, clicks ${s1.doc.click})`);
    const ax0 = await axInteractive(cdp);
    check(ax0.n === 0, `F8 the accessibility tree exposes no interactive node (${ax0.n}${ax0.n ? `: ${ax0.names.join(', ')}` : ''})`);
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 12_000, polling: 100 });
    const gone = (Date.now() - t0) / 1000;
    await sleep(300);
    const s2 = await page.evaluate(STATE), aria = await page.evaluate(TOPARIA), busy = await page.evaluate(() => document.querySelectorAll('[aria-busy]').length);
    check(gone >= 8.5 && gone <= 11.5 && s2.fence === false, `F8 the cover went at the 9 s latest time (${gone.toFixed(1)} s from the load) and the fence is off (${s2.fence})`);
    check(busy === 0, `F8 nothing is aria-busy after it (${busy})`);
    const diff = [...new Set([...Object.keys(aria), ...Object.keys(ctl.aria)])].filter(k => aria[k] !== ctl.aria[k]);
    check(diff.length === 0, `F8 the top-level aria attributes are a no-cover, no-bundle load's${diff.length ? ` (differ: ${diff.map(k => `${k} ${aria[k] ?? 'absent'} vs ${ctl.aria[k] ?? 'absent'}`).join(' ')})` : ''}`);
    const ax1 = await axInteractive(cdp);
    check(ax1.n === ctl.ax.n, `F8 the accessibility tree is a no-cover, no-bundle load's (${ax1.n} interactive vs ${ctl.ax.n})`);
    const k0 = s2.doc.keydown; await page.keyboard.press('KeyX');
    check((await page.evaluate(STATE)).doc.keydown === k0 + 1, 'F8 keys reach the page after it');
  } catch (e) {
    check(false, `harness: ${e.message.split('\n')[0]}`);
  }
  check(offsite.length === 0 && ctl.offsite === 0, `no request off the site (${offsite.length + ctl.offsite})`);
  await context.close();
  return C;
}

const views = opt.view.split(',').map(s => s.trim()).filter(Boolean);
const runs = [];
for (const view of views) for (const lang of opt.lang.split(',').map(s => s.trim()).filter(Boolean)) {
  const [w, h] = view.split('x').map(Number);
  runs.push({ name: `${view} ${lang}`, lang, w, h, touch: w < 1000 || (w > h && h <= 500) });
}
const jobs = runs.map(v => b => run(b, v));
if (!opt['no-f8']) for (const v of runs.filter(v => (v.w === 390 && v.lang === 'en') || (v.w === 1440 && v.lang === 'ja'))) jobs.push(b => runNoBundle(b, v));
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const results = [];
let next = 0;
await Promise.all(Array.from({ length: Math.max(1, Number(opt.parallel) || 1) }, async () => { while (next < jobs.length) { const j = jobs[next++]; results.push(await j(browser)); } }));
await browser.close();
let oks = 0; const fails = [];
for (const r of results) { for (const l of r.lines) console.log(l); oks += r.oks; fails.push(...r.fails); }
console.log(fails.length ? `\n${fails.length} check(s) failed, ${oks} ok:\n  ${fails.join('\n  ')}` : `\nall load-cover fence checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
