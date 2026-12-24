#!/usr/bin/env node
// First-5-minute playtest & UX friction audit (headless Chromium, MUTED): what a new visitor meets in the first minutes,
// measured through the page's own controls, on a desktop (1440×900) and a phone (390×844) viewport.
//
//   node scripts/ci/first5-audit.mjs --demo-dir permutation-gateway/demo/dist \
//        --target world4=spectate:http://127.0.0.1:41240/frontier/frontier/ --out <dir> [--md <file>] [--json <file>]
//   node scripts/ci/first5-audit.mjs --fixture --out <dir>           (the loopback fixture pages: what the test runs)
//
//   --target NAME=MODE:URL   a page to audit (repeatable). MODE:
//       play      start as a visitor does and play: choose a nation → start → the first `--turns` turns (default 5).
//                 Only for a page that keeps its world in the browser (the walletless demo, the fixture).
//       spectate  look only: intro → nation picker → choose a nation → is a start control offered? It is NEVER pressed,
//                 and every request other than GET/HEAD (and the read-only POSTs matching --allow-post) is aborted and
//                 reported, so a live world cannot be changed.
//   --demo-dir DIR           serve a built walletless demo (permutation-gateway/demo: `node build.mjs`) from a loopback
//                            port in 45210–45249 and audit it in play mode (target name `demo`)
//   --fixture                start scripts/ci/first5-audit-fixture.mjs and audit its two pages (no demo build, no world)
//   --viewports desktop,mobile   --turns 5   --turn-timeout-ms 40000 (per turn)
//   --max-controls 25 --probe-ms 70000   (controls pressed, and the time for it, per step)
//   --lang en|ja   --no-fail (exit 0 even when a run fails: the report is the purpose)
//
// Measured per page × viewport (JSON + Markdown, screenshots under <out>/shots):
//   - time to the first control shown, to the first answered press (time-to-first-action), to the first turn;
//   - dead controls: every visible control is pressed once; one that changes nothing (no DOM change other than what the
//     page changes on its own, no address change, no change in the picture) is dead; one that throws is an error;
//   - console errors and uncaught page errors (any fails the run);
//   - layout: no sideways scroll, the key controls inside the viewport and not covered, no overlapping controls;
//   - forbidden words in what a player can read (text, title / aria-label / placeholder): `wallet`, `connect`, `sign-up`
//     and their Japanese forms (ウォレット, サインアップ, 接続 as a wallet prompt) — all fail a run (S1; first5-audit-lib.mjs).
// Scoring and the report text: first5-audit-lib.mjs. Exit 0 = every run passes, 1 = findings, 2 = the audit itself broke.
//
// Sound: the browser starts through scripts/browser/muted.mjs (`--mute-audio`, read back from its command line before any
// page opens), the page's own sound settings are stored OFF before its first script runs, every media element is muted,
// and the sound button is never pressed. Never touches ports 41920–41989; play mode is refused on 41000–41999.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { muted, assertMuted } from '../browser/muted.mjs';
import { scanForbidden, dedupeHits, classifyControl, layoutFindings, scoreRun, rankFriction, renderMarkdown } from './first5-audit-lib.mjs';
import { startFixture, PORTS } from './first5-audit-fixture.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

export const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
/** The page's controls by the selectors the game page uses (permutation-server/web/frontier; the fixture copies them). */
export const SEL = {
  intro: '[data-act="intro-close"]',
  pick: '[data-act="pick-faction"]',
  go: '[data-stable="join-go"]',
  joined: '#tabs [data-tab="holding"], #tabs [data-tab]',
  turn: '#bell-pill',
  closeDrawer: '[data-act="drawer-close"]',
};
const CONTROLS = 'button, [role="tab"], [role="button"], a[href], summary, [data-act], [data-tab], [data-drawer], [data-lens], input[type="button"], input[type="submit"]';
// never pressed anywhere: sound (the audit stays silent), the start control (pressed by the flow itself, in play mode
// only), links that leave the page, controls that start the world over
const NEVER = { sel: '#sound-btn, [data-act="sound"], [data-act*="bgm"], [data-act*="music"], [data-act*="bell-sound"], [data-stable="join-go"], .sample-reset, a[href]:not([href^="#"]), input[type="file"]',
  act: /sound|mute|music|bgm|bell|reset|restart|again|wipe|delete|clear|new-world|logout/i,
  label: /\b(?:un)?mute\b|sound|music|bgm|start over|play again|play online|\breset\b|音|ミュート|やり直|最初から|オンラインで/i };
// pressed even where a pattern above would stop them: they only open or close a panel
const SAFE = '[data-act="tab"], [data-act="intro-close"], [data-act="join-open"], [data-act="drawer-close"], #bell-pill[data-act="dial"]';
// spectate mode also never presses anything that could send an order
const NEVER_SPECTATE = { sel: 'button[type="submit"], input[type="submit"], form button:not([type="button"])', act: /join|send|submit|claim|pay|fund|buy|sell|order|train|build|march|depart|muster|harvest|file|vote|post|confirm/i };
const TOGGLES = '.lang-toggle, [data-act="lang"]';   // pressed twice, so the page is left as it was
// the page's own sound switches (permutation-server/web/frontier/fx/audio.mjs MUTE_KEY, fx/music.mjs BGM_KEY)
const SOUND_OFF = { 'ps-ffx:v1': { v: 1, muted: true }, 'wylls-bgm:v1': { v: 1, on: false } };

// playwright-core is not a dependency of scripts/ci: it is taken from the demo package's node_modules (or from the package
// FIRST5_PLAYWRIGHT_FROM names). A computed import: the key-test scan cannot follow it, so the test is run under a review
// (scripts/ci/node-key-reviewed.txt) — what it loads is the browser driver, which starts the muted Chromium.
async function loadPlaywright() {
  const roots = [process.env.FIRST5_PLAYWRIGHT_FROM, join(REPO, 'permutation-gateway/demo/package.json'), join(REPO, 'permutation-gateway/screens/package.json'), import.meta.url].filter(Boolean);
  for (const from of roots) {
    let file; try { file = createRequire(from).resolve('playwright-core'); } catch { continue; }
    const m = await import(pathToFileURL(file).href);
    return m.default?.chromium ? m.default : m;
  }
  return null;
}
/** playwright-core and its Chromium, or the reason there is none (the test skips its browser part on that). */
export async function browserAvailable() {
  const pw = await loadPlaywright();
  if (!pw) return { ok: false, why: 'playwright-core is not installed (npm ci in permutation-gateway/demo)' };
  try { const exe = pw.chromium.executablePath(); if (!exe || !existsSync(exe)) return { ok: false, why: `no Chromium at ${exe} (npx playwright-core install chromium)` }; } catch (e) { return { ok: false, why: e.message }; }
  return { ok: true, pw };
}

export function checkTarget(t) {
  const u = new URL(t.url), port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  if (!['play', 'spectate'].includes(t.mode)) throw new Error(`target ${t.name}: mode must be play or spectate, not ${t.mode}`);
  if (port >= 41920 && port <= 41989) throw new Error(`target ${t.name}: ports 41920–41989 are the owner's local world; never opened`);
  if (t.mode === 'play' && port >= 41000 && port <= 41999) throw new Error(`target ${t.name}: play mode is refused on a live local world (port ${port}); use spectate`);
  return t;
}

// ---- in the page ----------------------------------------------------------------------------------------------------
/** Runs before the page's own scripts: sound off (settings + media elements), and the change recorder for presses. */
function initScript(soundOff) {
  try { for (const [k, v] of Object.entries(soundOff)) localStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage: the browser is muted anyway */ }
  try {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { this.muted = true; this.volume = 0; return play.apply(this, a); };
  } catch { /* no media */ }
  const key = n => {
    const el = n?.nodeType === 1 ? n : n?.parentElement; if (!el) return '?';
    const one = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    const out = []; for (let e = el, i = 0; e && e.nodeType === 1 && i < 4; e = e.parentElement, i++) out.unshift(one(e));
    return out.join('>');
  };
  const ser = list => [...list].map(n => (n.nodeType === 1 ? n.outerHTML : n.nodeValue ?? '')).join('');
  const R = { obs: null, phase: null, ambient: new Set(), after: new Set(), errors: [] };
  const note = recs => {
    for (const m of recs) {
      let k = null;
      if (m.type === 'attributes') { if (m.attributeName === 'data-f5-volatile' || m.target.getAttribute(m.attributeName) === m.oldValue) continue; k = key(m.target) + '@' + m.attributeName; }
      else if (m.type === 'characterData') { if (m.target.nodeValue === m.oldValue) continue; k = key(m.target); }
      else { if (ser(m.removedNodes) === ser(m.addedNodes)) continue; k = key(m.target); }   // the same content drawn again is no change
      if (R.phase === 'after') R.after.add(k);
      else {
        R.ambient.add(k);
        // masked in the pictures — small things only (a clock, a counter): never the map, what holds it, or a layer over it
        const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (el && el !== document.body && el !== document.documentElement && el.tagName !== 'CANVAS' && !el.querySelector('canvas')) {
          const r = el.getBoundingClientRect();
          if (r.width * r.height <= 0.12 * innerWidth * innerHeight) el.setAttribute('data-f5-volatile', '');
        }
      }
    }
  };
  globalThis.__f5 = {
    start() { R.ambient = new Set(); R.after = new Set(); R.phase = 'ambient'; R.obs?.disconnect(); R.obs = new MutationObserver(note); R.obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true, attributeOldValue: true, characterDataOldValue: true }); },
    mark() { if (R.obs) note(R.obs.takeRecords()); R.phase = 'after'; },
    peek() { if (R.obs) note(R.obs.takeRecords()); return { ambient: [...R.ambient], after: [...R.after] }; },
    stop() { if (R.obs) { note(R.obs.takeRecords()); R.obs.disconnect(); R.obs = null; } return { ambient: [...R.ambient], after: [...R.after] }; },
  };
}

/** The page's own sound switches after a press: any that is no longer OFF is put back (settings, then the live handles
 *  `__fxAudio` / `__fxMusic` of fx/audio.mjs and fx/music.mjs). Returns the switches found on. The browser itself is
 *  muted throughout (--mute-audio); this keeps the page's setting off as well (owner rule 2026-12-08). */
function soundGuard(soundOff) {
  const on = [];
  try {
    const read = k => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
    const a = globalThis.__fxAudio, m = globalThis.__fxMusic;
    if (read('ps-ffx:v1')?.muted !== true || a?.muted === false) on.push('sound');
    if (read('wylls-bgm:v1')?.on !== false || m?.on === true) on.push('music');
    if (read('wylls-bell:v1')?.on === true) on.push('bell');
    if (on.length) {
      try { a?.setMuted?.(true); } catch { /* storage below */ }
      try { m?.setOn?.(false); } catch { /* storage below */ }
      try { if (on.includes('bell')) a?.setBellOn?.(false); } catch { /* storage below */ }
      for (const [k, v] of Object.entries(soundOff)) localStorage.setItem(k, JSON.stringify(v));
      if (on.includes('bell')) localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
    }
  } catch { /* no storage */ }
  return on;
}

/** One look at the page: its width, the controls, the key controls, and every text a player can read. */
function collect({ controlSel, must, never, safe, neverAct, neverLabel }) {
  const vw = innerWidth, vh = innerHeight;
  const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : getComputedStyle(el).visibility !== 'hidden'); };
  const esc = v => String(v).replace(/["\\]/g, '\\$&');
  const selOf = el => {
    if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) return '#' + CSS.escape(el.id);
    let base = el.tagName.toLowerCase();
    for (const a of ['data-act', 'data-tab', 'data-stable', 'data-drawer', 'data-lens', 'data-fold', 'name']) if (el.hasAttribute(a)) base += `[${a}="${esc(el.getAttribute(a))}"]`;
    if (base === el.tagName.toLowerCase() && typeof el.className === 'string' && el.className.trim()) base += '.' + el.className.trim().split(/\s+/).slice(0, 2).map(c => CSS.escape(c)).join('.');
    const all = [...document.querySelectorAll(base)];
    return all.length === 1 ? base : `${base} >> nth=${all.indexOf(el)}`;
  };
  const pathOf = el => { const p = []; for (let e = el; e && e.parentElement; e = e.parentElement) p.unshift([...e.parentElement.children].indexOf(e)); return p.join('/') + '/'; };
  const label = el => (el.innerText || el.getAttribute('aria-label') || el.title || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const rect = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const top = el => {
    const r = el.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    if (cx < 0 || cy < 0 || cx >= vw || cy >= vh) return { topmost: null };
    const t = document.elementFromPoint(cx, cy);
    if (!t || el.contains(t) || t.contains(el)) return { topmost: true };
    // "covered by another control" = a control of about its own size sits on it; a panel or dialog opened over it is not that
    const tc = t.closest(controlSel), tr = tc?.getBoundingClientRect();
    const byControl = !!tc && !tc.contains(el) && tr.width * tr.height <= 4 * r.width * r.height;
    return { topmost: false, coveredBy: selOf(byControl ? tc : t), coveredByControl: byControl };
  };
  const scrollClipped = el => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
  const all = [...document.querySelectorAll(controlSel)].filter(el => shown(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
  const leaf = all.filter(el => !all.some(o => o !== el && el.contains(o)));
  const inView = leaf.filter(el => { const r = el.getBoundingClientRect(); return r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh; });
  const reNever = new RegExp(neverAct.source, neverAct.flags), reLabel = new RegExp(neverLabel.source, neverLabel.flags);
  const controls = inView.map(el => {
    // its own data-act / id and those of what it sits in (a press on a button inside `[data-act="fx-sound"]` is that act)
    let acts = el.id; for (let e = el; e && e !== document.body; e = e.parentElement) acts += ` ${e.getAttribute('data-act') ?? ''}`;
    const text = label(el);
    return { selector: selOf(el), text, ...rect(el), ...top(el), path: pathOf(el), scrollClipped: scrollClipped(el), key1: must.some(m => el.matches(m.selector)),
      key: `${el.tagName}|${el.id}|${el.dataset.act ?? ''}|${el.dataset.tab ?? ''}|${el.dataset.drawer ?? ''}|${el.dataset.lens ?? ''}|${text.replace(/\d+/g, '#')}`,
      selected: ['aria-selected', 'aria-pressed'].some(a => el.getAttribute(a) === 'true') || (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') || /(?:^|\s)(?:active|selected|current|on)(?:\s|$)/.test(typeof el.className === 'string' ? el.className : ''),
      never: !!el.closest(never) || (!el.matches(safe) && (reNever.test(acts) || reLabel.test(`${el.getAttribute('aria-label') ?? ''} ${el.title ?? ''} ${text}`))) };
  });
  const mustOut = must.map(m => {
    const el = [...document.querySelectorAll(m.selector)].find(shown) ?? document.querySelector(m.selector);
    return el ? { ...m, found: true, visible: shown(el), ...rect(el), ...top(el) } : { ...m, found: false, visible: false };
  });
  const wide = [...document.body.querySelectorAll('*')].filter(el => shown(el)).map(el => ({ el, r: el.getBoundingClientRect() })).filter(o => o.r.right > vw + 1 && o.r.width > 0).sort((a, b) => b.r.right - a.r.right).slice(0, 5).map(o => ({ selector: selOf(o.el), x: Math.round(o.r.x), w: Math.round(o.r.width) }));
  const texts = [{ text: document.title, selector: 'title', where: 'the page title' }];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(), i = 0; n && i < 6000; n = tw.nextNode()) {
    const p = n.parentElement; if (!p || !n.nodeValue.trim() || /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName) || !shown(p)) continue;
    texts.push({ text: n.nodeValue, selector: selOf(p), where: 'text' }); i++;
  }
  for (const el of document.body.querySelectorAll('[title], [aria-label], [placeholder], [alt]')) {
    if (!shown(el)) continue;
    for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (el.getAttribute(a)) texts.push({ text: el.getAttribute(a), selector: selOf(el), where: `the ${a} attribute` });
  }
  return { scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), clientWidth: document.documentElement.clientWidth, wide, controls, must: mustOut, texts };
}

// ---- one run: one page in one viewport --------------------------------------------------------------------------
async function auditOne(browser, target, vpName, opt) {
  const vp = VIEWPORTS[vpName], spectate = target.mode === 'spectate', log = opt.log;
  const context = await browser.newContext({ ...vp, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.addInitScript(initScript, SOUND_OFF);
  const run = { target: target.name, url: target.url, mode: target.mode, viewport: vpName, size: `${vp.viewport.width}×${vp.viewport.height}`, metrics: { turnMs: [] }, steps: [], controls: [], neverPressed: [],
    consoleErrors: [], pageErrors: [], httpErrors: [], blockedWrites: [], blocked: [], forbidden: [], soundSwitches: [], turnsWanted: spectate ? 0 : opt.turns, turnSelector: SEL.turn };
  let stepName = 'load';
  const allowPost = new RegExp(opt.allowPost);
  if (spectate) await context.route('**/*', r => {
    const q = r.request(), m = q.method();
    if (m === 'GET' || m === 'HEAD' || (m === 'POST' && allowPost.test(new URL(q.url()).pathname))) return r.continue();
    run.blockedWrites.push({ method: m, url: q.url(), step: stepName });
    return r.abort('blockedbyclient');
  });
  const page = await context.newPage();
  const pressErrors = [];
  page.on('pageerror', e => { run.pageErrors.push({ text: String(e.message).slice(0, 300), step: stepName }); pressErrors.push(String(e.message).slice(0, 200)); });
  page.on('console', m => { if (m.type() === 'error') run.consoleErrors.push({ text: m.text().slice(0, 300), url: m.location()?.url || null, step: stepName }); });
  page.on('response', r => { if (r.status() >= 400) run.httpErrors.push({ status: r.status(), url: r.url(), step: stepName }); });
  const shotDir = join(opt.outDir, 'shots'); mkdirSync(shotDir, { recursive: true });
  const slug = s => String(s).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
  // the visitor's clock: time the audit itself spends pressing every control (and reloading afterwards) is taken out
  let paused = 0;
  const t0 = Date.now(), at = () => Date.now() - t0 - paused;
  const offClock = async fn => { const a = Date.now(); try { return await fn(); } finally { paused += Date.now() - a; } };
  const seen = (sel, timeout) => page.locator(sel).first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);
  /** Shown and answering a press at its centre (a cover that fades out, a card that fades in: not yet). */
  const ready = (sel, timeout) => page.waitForFunction(sel => [...document.querySelectorAll(sel)].some(el => {
    const r = el.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0) || !(el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true)) return false;
    const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && (el.contains(t) || t.contains(el));
  }), sel, { timeout, polling: 50 }).then(() => true, () => false);
  const look = must => page.evaluate(collect, { controlSel: CONTROLS, must, safe: SAFE, never: NEVER.sel + (spectate ? ', ' + NEVER_SPECTATE.sel : ''),
    neverAct: { source: spectate ? `${NEVER.act.source}|${NEVER_SPECTATE.act.source}` : NEVER.act.source, flags: 'i' }, neverLabel: { source: NEVER.label.source, flags: 'i' } });
  /** Record one step: a screenshot, the layout checks, the forbidden-word scan. Returns the look. */
  async function step(name, must = [], afterPresses = false) {
    stepName = name;
    const file = join(shotDir, `${slug(target.name)}-${vpName}-${slug(name)}.png`), shot = relative(opt.outDir, file);
    await page.screenshot({ path: file }).catch(() => {});
    const snap = await look(must);
    const layout = layoutFindings(snap, vp.viewport, { mobile: !!vp.isMobile, afterPresses });
    for (const h of dedupeHits(scanForbidden(snap.texts))) run.forbidden.push({ ...h, step: name, shot });
    run.steps.push({ name, atMs: at(), shot, layout, controls: snap.controls.length });
    log(`    step ${name}: ${snap.controls.length} controls, ${layout.length} layout finding(s)`);
    return snap;
  }
  const block = async (name, selector, detail, evidence) => {
    const file = join(shotDir, `${slug(target.name)}-${vpName}-blocked-${slug(name)}.png`); await page.screenshot({ path: file }).catch(() => {});
    run.blocked.push({ step: name, selector, detail, evidence, shot: relative(opt.outDir, file) }); log(`    BLOCKED at ${name}: ${detail}`);
  };
  /** Press every control of this look once and judge what it did. */
  async function probe(name, snap, budgetMs, keyFirst = false) {
    stepName = name;
    const until = Date.now() + budgetMs, done = new Set(run.controls.filter(c => c.step === name).map(c => c.key));
    await page.evaluate(() => globalThis.__f5.start()); await sleep(1500);                       // what the page changes on its own
    const volatile = new Set((await page.evaluate(() => globalThis.__f5.stop())).ambient);
    // the picture is asked only where a press can change something the DOM does not show: a page with a canvas (the map).
    // What the page redraws on its own (the clock) is masked out of it.
    const canvas = await page.evaluate(() => [...document.querySelectorAll('canvas')].some(c => { const r = c.getBoundingClientRect(); return r.width * r.height > 10_000 && (c.checkVisibility?.() ?? true); })).catch(() => false);
    const picture = () => (canvas ? page.screenshot({ mask: [page.locator('[data-f5-volatile]')], animations: 'disabled' }).catch(() => null) : null);
    // keyFirst (the nation picker): the step's key controls first — a later press may close the panel they are on
    let list = keyFirst ? [...snap.controls.filter(c => c.key1), ...snap.controls.filter(c => !c.key1)] : snap.controls, pressed = 0;
    for (let pass = 0; pass < 2 && pressed < opt.maxControls && Date.now() < until; pass++) {
      if (pass) list = (await look([])).controls;
      for (const c of list) {
        if (pressed >= opt.maxControls || Date.now() > until) break;
        if (done.has(c.key)) continue; done.add(c.key);
        if (c.never) { if (!run.neverPressed.includes(c.selector)) run.neverPressed.push(c.selector); continue; }
        const loc = page.locator(c.selector).first();
        const rec = { selector: c.selector, text: c.text, key: c.key, step: name, errors: [] };
        const free = () => loc.evaluate(el => {
          const r = el.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0) || el.disabled) return 'gone';
          const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (t && !el.contains(t) && !t.contains(el)) return 'covered';
          // "already the selected one" is read now, not when the step began: earlier presses change which tab is current
          const sel = ['aria-selected', 'aria-pressed'].some(a => el.getAttribute(a) === 'true') || (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') || /(?:^|\s)(?:active|selected|current|on)(?:\s|$)/.test(typeof el.className === 'string' ? el.className : '');
          return sel ? 'free selected' : 'free';
        }).catch(() => 'gone');
        let state = await free();
        if (state === 'covered') { await page.keyboard.press('Escape').catch(() => {}); await sleep(200); state = await free(); }
        if (state === 'covered' && !(await loc.evaluate((el, s) => !!el.closest('#panel, .drawer, [role="dialog"]') || el.matches(s), SEL.closeDrawer).catch(() => true))) {
          await page.locator(SEL.closeDrawer).first().click({ timeout: 1000 }).catch(() => {}); await sleep(300); state = await free();   // a panel an earlier press opened
        }
        if (!state.startsWith('free')) { run.controls.push({ ...rec, result: 'skipped', why: state === 'gone' ? 'no longer shown after an earlier press' : 'under another element (see the layout findings, or opened by an earlier press)' }); continue; }
        const twice = await loc.evaluate((el, sel) => el.matches(sel), TOGGLES).catch(() => false);
        await loc.hover({ timeout: 1500 }).catch(() => {});
        const href = page.url(); pressErrors.length = 0;
        const a1 = await picture();
        await page.evaluate(() => globalThis.__f5.start()); await sleep(250);
        const a2 = await picture();
        await page.evaluate(() => globalThis.__f5.mark());
        const obs = { clicked: false, selectedBefore: state === 'free selected', errors: rec.errors, canvas };
        try { await loc.click({ timeout: 2500 }); obs.clicked = true; } catch (e) { obs.blockedBy = (String(e.message).match(/(<[^>]+>[^\n]*intercepts pointer events|element is not [a-z ]+|outside of the viewport)/i)?.[0] ?? String(e.message).split('\n')[0]).slice(0, 200); }
        let muts = { ambient: [], after: [] };
        for (let i = 0; i < 7; i++) { await sleep(100); muts = await page.evaluate(() => globalThis.__f5.peek()).catch(() => muts); if (muts.after.some(k => !volatile.has(k) && !muts.ambient.includes(k))) break; }
        muts = await page.evaluate(() => globalThis.__f5.stop()).catch(() => muts);
        for (const k of muts.ambient) volatile.add(k);
        const b = await picture();
        obs.domChanged = muts.after.some(k => !volatile.has(k));
        obs.ambientDom = !obs.domChanged && muts.after.length > 0;
        obs.urlChanged = page.url() !== href;
        obs.ambientPixels = !!(a1 && a2) && !a1.equals(a2);
        obs.pixelsChanged = !!(a2 && b) && !a2.equals(b);
        obs.noPicture = canvas && !(a1 && a2 && b);
        const sounded = await page.evaluate(soundGuard, SOUND_OFF).catch(() => []);
        if (sounded.length) { run.soundSwitches.push({ selector: c.selector, text: c.text, step: name, switched: sounded }); log(`    ! "${c.text}" (${c.selector}) switched the page's ${sounded.join(' + ')} on: switched off again (the browser is muted throughout)`); }
        rec.errors.push(...pressErrors);
        rec.result = classifyControl(obs); if (obs.blockedBy) rec.blockedBy = obs.blockedBy;
        rec.saw = { dom: obs.domChanged, ownChanges: obs.ambientDom, address: obs.urlChanged, canvas, picture: canvas ? (a1 && a2 && b ? { before: obs.ambientPixels, after: obs.pixelsChanged } : 'not taken') : 'not asked' };
        run.controls.push(rec); pressed++;
        if (twice && obs.clicked) { await page.locator(c.selector).first().click({ timeout: 2500 }).catch(() => {}); await sleep(300); }
        if (obs.urlChanged) { await page.goBack().catch(() => {}); await sleep(500); }
      }
    }
    const by = {}; for (const c of run.controls.filter(c => c.step === name)) by[c.result] = (by[c.result] ?? 0) + 1;
    log(`    pressed at ${name}: ${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing'}`);
  }
  const readTurn = () => page.locator(SEL.turn).first().innerText({ timeout: 800 }).then(t => { const m = t.replace(/\s+/g, ' ').match(/\d+/); return m ? Number(m[0]) : null; }, () => null);
  /** From a fresh load to the nation picker (the intro card closed when there is one). */
  async function toPicker(measure) {
    await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    if (!(await seen(`${SEL.intro}, ${SEL.pick}`, opt.loadTimeoutMs))) return false;
    if (measure) run.metrics.firstShownMs = at();
    await ready(`${SEL.intro}, ${SEL.pick}`, 8000);          // never ready: the step's own checks name the cover
    if (measure) run.metrics.firstControlMs = at();
    if (await page.locator(SEL.intro).first().isVisible().catch(() => false)) {
      if (measure) await step('landing', [{ selector: SEL.intro, label: 'the first button' }]);
      await page.locator(SEL.intro).first().click({ timeout: 5000 }).catch(() => {});
      if (!(await seen(SEL.pick, 15_000))) return false;
      await ready(SEL.pick, 8000);
      if (measure) { run.metrics.firstActionMs = at(); run.metrics.firstActionSelector = SEL.intro; }
    }
    return true;
  }

  try {
    log(`  ${target.name} ${vpName} (${target.mode}) ${target.url}`);
    if (!(await toPicker(true))) {
      await step('load');
      const said = await page.locator('body').innerText({ timeout: 1500 }).then(t => t.replace(/\s+/g, ' ').trim().slice(-500), () => '');
      await block('load', `${SEL.intro}, ${SEL.pick}`, `no first control (${SEL.intro} or ${SEL.pick}) within ${opt.loadTimeoutMs} ms of opening the page`, `the page ends with: “${said}”`);
    }
    else {
      const picker = await step('picker', [{ selector: SEL.pick, label: 'the nation buttons' }]);
      // the presses may have closed the picker: start over from a fresh load (a new visitor's state; nothing was joined)
      await offClock(async () => {
        await probe('picker', picker, opt.probeMs, true);
        if (!(await page.locator(SEL.pick).first().isVisible().catch(() => false)) || page.url() !== target.url) { stepName = 'picker (again)'; if (!(await toPicker(false))) await block('picker', SEL.pick, 'the nation picker did not come back after a reload'); }
      });
      const n = await page.locator(SEL.pick).count();
      if (n) {
        stepName = 'picked';
        await page.locator(SEL.pick).nth(Math.min(1, n - 1)).click({ timeout: 5000 }).catch(e => block('picked', SEL.pick, `the nation button could not be pressed: ${String(e.message).split('\n')[0]}`));
        if (run.metrics.firstActionMs == null) { run.metrics.firstActionMs = at(); run.metrics.firstActionSelector = SEL.pick; }
        const hasGo = await seen(`${SEL.go}:not([disabled])`, spectate ? 8000 : 30_000);
        if (hasGo) { await ready(SEL.go, 5000); run.metrics.startShownMs = at(); }
        await step('picked', hasGo ? [{ selector: SEL.go, label: 'the start button' }] : []);
        if (!hasGo) {
          const said = await page.locator('#panel, main, body').first().innerText({ timeout: 1500 }).then(t => t.replace(/\s+/g, ' ').trim().slice(0, 900), () => '');
          await block('picked', SEL.go, `after choosing a nation no start control (${SEL.go}) is offered: a new visitor cannot begin`, `the panel says: “${said}”`);
        } else if (!spectate) {
          stepName = 'start';
          const ok = await page.locator(`${SEL.go}:not([disabled])`).first().click({ timeout: 5000 }).then(() => true, e => block('start', SEL.go, `the start button could not be pressed: ${String(e.message).split('\n')[0]}`).then(() => false));
          if (ok && !(await seen(SEL.joined, 45_000))) await block('start', SEL.joined, 'the village view did not open within 45 s of pressing start');
          else if (ok) {
            run.metrics.joinedMs = at();
            let first = await readTurn(); for (let i = 0; first == null && i < 40; i++) { await sleep(250); first = await readTurn(); }
            const joined = await step('joined', [{ selector: SEL.turn, label: 'the turn counter' }, { selector: SEL.joined, label: 'the bottom tabs' }]);
            let turn = first, last = Date.now();
            const watch = (async () => {
              const end = Date.now() + opt.turnTimeoutMs * opt.turns;
              while (first != null && turn - first < opt.turns && Date.now() < end) { await sleep(200); const t = await readTurn(); if (t != null && t > turn) { run.metrics.turnMs.push(Date.now() - last); last = Date.now(); turn = t; } }
            })();
            await probe('joined', joined, opt.probeMs);
            stepName = `turns ${first}…`; await watch;
            run.metrics.turnsSeen = first == null ? 0 : Math.min(opt.turns, turn - first); run.metrics.firstTurn = first;
            await page.keyboard.press('Escape').catch(() => {});
            await step(`after ${run.metrics.turnsSeen} turns`, [{ selector: SEL.turn, label: 'the turn counter' }], true);
          }
        }
        if (spectate) {
          // the world as a spectator sees it: the picker closed, the map and its bars
          stepName = 'spectate';
          if (await page.locator(SEL.closeDrawer).first().isVisible().catch(() => false)) await page.locator(SEL.closeDrawer).first().click({ timeout: 3000 }).catch(() => {});
          await sleep(600);
          const map = await step('spectate', (await page.locator(SEL.turn).count()) ? [{ selector: SEL.turn, label: 'the turn counter' }] : []);
          await probe('spectate', map, opt.probeMs);
        }
      }
    }
  } catch (e) {
    await block(stepName, null, `the audit stopped: ${String(e.message).split('\n')[0]}`);
  } finally {
    await context.close().catch(() => {});
  }
  run.result = scoreRun(run);
  log(`    → score ${run.result.score}, ${run.result.pass ? 'pass' : 'FAIL'} (S1 ${run.result.counts.S1}, S2 ${run.result.counts.S2}, S3 ${run.result.counts.S3})`);
  return run;
}

/** Audit `targets` ([{name, mode, url}]) in `viewports`; writes <outDir>/first5-audit.{json,md} and returns the report. */
export async function runAudit({ targets, viewports = ['desktop', 'mobile'], outDir, turns = 5, turnTimeoutMs = 40_000, maxControls = 25, probeMs = 70_000, loadTimeoutMs = 30_000,
  lang = 'en', allowPost = '/act/context$', log = () => {}, title } = {}) {
  if (!targets?.length) throw new Error('no target');
  targets.forEach(checkTarget);
  for (const v of viewports) if (!VIEWPORTS[v]) throw new Error(`unknown viewport ${v}`);
  const av = await browserAvailable(); if (!av.ok) throw new Error(av.why);
  mkdirSync(outDir, { recursive: true });
  const browser = await av.pw.chromium.launch(muted({ headless: true }));
  const report = { tool: 'scripts/ci/first5-audit.mjs', generatedAt: new Date().toISOString(), browser: { muted: false, version: browser.version() }, options: { viewports, turns, maxControls, lang }, runs: [] };
  try {
    const argv = await assertMuted(browser);            // throws unless this very browser runs with --mute-audio
    report.browser.muted = true; report.browser.args = argv.filter(a => /mute|headless/.test(a));
    for (const t of targets) for (const v of viewports) {
      report.runs.push(await auditOne(browser, t, v, { outDir, turns, turnTimeoutMs, maxControls, probeMs, loadTimeoutMs, lang, allowPost, log }));
      save(targets.length * viewports.length);            // after every run: a stopped audit keeps what it measured
    }
  } finally {
    await browser.close().catch(() => {});
  }
  save(report.runs.length);
  return report;
  function save(planned) {
    report.friction = rankFriction(report.runs);
    report.complete = report.runs.length === planned;
    report.pass = report.complete && report.runs.every(r => r.result.pass);
    writeFileSync(join(outDir, 'first5-audit.json'), JSON.stringify(report, null, 1) + '\n');
    writeFileSync(join(outDir, 'first5-audit.md'), renderMarkdown(report, { title }) + '\n');
  }
}

export function parseTarget(s) {
  const m = /^([\w.-]+)=(play|spectate):(https?:\/\/.+)$/.exec(s);
  if (!m) throw new Error(`--target wants NAME=play|spectate:URL, got ${s}`);
  return { name: m[1], mode: m[2], url: m[3] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { values: o } = parseArgs({ options: {
    target: { type: 'string', multiple: true, default: [] }, 'demo-dir': { type: 'string' }, fixture: { type: 'boolean', default: false }, out: { type: 'string' }, md: { type: 'string' }, json: { type: 'string' },
    viewports: { type: 'string', default: 'desktop,mobile' }, turns: { type: 'string', default: '5' }, 'turn-timeout-ms': { type: 'string', default: '40000' }, 'max-controls': { type: 'string', default: '25' },
    'probe-ms': { type: 'string', default: '70000' }, lang: { type: 'string', default: 'en' }, 'allow-post': { type: 'string', default: '/act/context$' }, 'no-fail': { type: 'boolean', default: false }, title: { type: 'string' },
  } });
  const closers = [];
  let code = 2;
  try {
    if (!o.out) throw new Error('--out <dir> is required');
    const targets = o.target.map(parseTarget);
    if (o['demo-dir']) {
      const dir = resolve(o['demo-dir']);
      if (!existsSync(join(dir, 'index.html'))) throw new Error(`${dir} has no index.html: build the demo first (cd permutation-gateway/demo && node build.mjs)`);
      const { serveStatic } = await import('../../permutation-gateway/demo/serve.mjs');
      let srv = null;
      for (let p = PORTS.from; p <= PORTS.to && !srv; p++) { try { srv = await serveStatic({ dir, port: p, prefix: '/play/' }); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; } }
      if (!srv) throw new Error(`no free port in ${PORTS.from}–${PORTS.to}`);
      closers.push(() => srv.close());
      targets.unshift({ name: 'demo', mode: 'play', url: srv.url });
    }
    if (o.fixture) {
      const fx = await startFixture(); closers.push(() => fx.close());
      targets.push({ name: 'fixture-demo', mode: 'play', url: `${fx.url}/demo/` }, { name: 'fixture-world', mode: 'spectate', url: `${fx.url}/frontier/frontier/` });
    }
    const report = await runAudit({ targets, viewports: o.viewports.split(',').filter(Boolean), outDir: resolve(o.out), turns: Number(o.turns), turnTimeoutMs: Number(o['turn-timeout-ms']),
      maxControls: Number(o['max-controls']), probeMs: Number(o['probe-ms']), lang: o.lang, allowPost: o['allow-post'], title: o.title, log: s => console.log(s) });
    if (o.json) writeFileSync(resolve(o.json), JSON.stringify(report, null, 1) + '\n');
    if (o.md) writeFileSync(resolve(o.md), renderMarkdown(report, { title: o.title }) + '\n');
    console.log(`${report.pass ? 'PASS' : 'FAIL'}: ${report.runs.filter(r => r.result.pass).length}/${report.runs.length} runs pass, ${report.friction.length} friction item(s); report in ${resolve(o.out)}`);
    code = report.pass || o['no-fail'] ? 0 : 1;
  } catch (e) {
    console.error(`first5-audit: ${e.message}`);
  } finally {
    for (const c of closers) await c().catch(() => {});
  }
  process.exit(code);
}
