// The owner's agent page is readable (p3-agent-phone-readability, 2026-12-25): the real agent.html with agent.css and
// fagent.mjs, over made-up answers of the relay (no chain, no agent, no model). No server and no port: the browser's
// requests are answered from the working tree. No key: agent-page.mjs is replaced by a start-up that hands fagent.mjs an
// address with no key behind it; anything but a GET is refused and counted. Muted (the page has no sound of its own).
// Measured at 390 x 844 and 1440 x 900 in both languages: nothing is cut, runs out of its box or lies over other words, no
// Japanese word is broken over two lines, the words stand out from what is behind them (4.5 : 1), every key and field is
// large enough, and every line and key can be scrolled into sight.
//   SHOTS=<directory>   CSS_FILE=<agent.css to try instead>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/', import.meta.url)), SHOTS = process.env.SHOTS ?? null, BASE = 'http://agent.test';
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
let browser;
before(async () => { browser = await chromium.launch(muted()); if (SHOTS) await mkdir(SHOTS, { recursive: true }); });
after(async () => { await browser?.close(); });

// ------------------------------------------------------------------ the relay's answers
const OWNER = 'So11111111111111111111111111111111111111112', AGENT = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', OTHER = 'SysvarRent111111111111111111111111111111111', ZERO = '1'.repeat(32), T0 = Date.UTC(2026, 11, 25, 3);
const FATES = ['not-sent', 'landed', 'failed', 'expired', 'pending', 'unknown', 'unqueryable'];
const HISTORY = [
  { type: 'created' }, { type: 'capability' }, { type: 'policy' }, { type: 'deposit', amount: '1250000000' }, { type: 'mode', mode: 'auto' }, { type: 'mode', mode: 'manual' },
  { type: 'spend', category: 'inference', amount: '12500', ok: true }, { type: 'spend', category: 'inference', amount: '12500', ok: false }, { type: 'spend', category: 'inference', amount: '12500', late: true }, { type: 'spend', category: 'game', amount: '3000000' },
  { type: 'network', category: 'network', amount: '5000', lamports: 1234567 }, { type: 'release', reason: 'operator-refund', amount: '12500' }, { type: 'release', reason: 'InferenceTimeout', amount: '12500' }, { type: 'unresolved', category: 'inference', amount: '12500' },
  { type: 'withdraw', amount: '123456789' }, { type: 'withdraw-failed', amount: '123456789' }, { type: 'undecided', kind: 'withdrawal' }, { type: 'undecided', kind: 'action' },
  { type: 'decision', driver: 'model', outcome: 'sent', action: 'Harvest', charged: '12500', reason: '食料が足りないので、先に畑を収穫してから兵を訓練します。The granary is nearly empty, so I harvest first.' },
  { type: 'decision', driver: 'model', outcome: 'rest', charged: '12500' }, { type: 'decision', driver: 'autopilot', cause: 'CallLimitReached', outcome: 'refused', action: 'Garrison', code: 'NotEnoughStamina' }, { type: 'decision', driver: 'autopilot', cause: 'InferenceFailed', outcome: 'failed', action: 'Build', code: 'HeraldUnreachable' }, { type: 'decision', driver: 'autopilot', outcome: 'sent', action: 'Train' },
  { type: 'action', name: 'Depart', status: 'refused', code: 'ActionNotAllowed', source: 'mcp' }, ...FATES.map((f, i) => ({ type: 'action', name: ['Muster', 'Harvest', 'Build', 'Train', 'Explore', 'Garrison', 'SetVigil'][i], status: f === 'not-sent' ? 'failed' : 'sent', ...(f === 'not-sent' ? { code: 'Unavailable' } : {}), key: f, source: 'runner' })),
].map((h, i) => ({ at: T0 + i * 61_000, ...h }));
const FULL = { ok: true, agentId: 'ag1', village: [-12, 7, 3], agentKey: AGENT, mode: 'manual', modeEpoch: 12, balance: { deposited: '1250000000', available: '1123456789', reserved: '12500', unresolved: '12500', pendingWithdraw: '123456789', withdrawn: '1000000', spent: { inference: '1237500', game: '3000000', network: '5000' } },
  withdrawals: [{ undecided: true, state: 'sending', amount: '123456789' }], holds: [], policy: { version: 14, allowed: ['Harvest', 'Build', 'Train', 'Muster', 'Garrison', 'Explore'], budget: { total: '1250000000', perDay: '12500000', callsPerDay: 48 } }, quota: { left: 37 }, driver: { state: 'stopped' }, delegation: { citizen: true, delegated: false, session: OWNER, expiry: 2, now: 1 }, history: HISTORY };
const on = { citizen: true, delegated: true, session: AGENT, expiry: 2, now: 1 };
/** One owner's page each: the agents, the view, the reads that fail. */
const WORLDS = {
  off: { terms: false }, unread: { season: false }, apps: {}, none: { mine: [] }, many: { mine: [['ag1', [-12, 7, 3], 'auto'], ['ag2', [3, 0, 0], 'manual'], ['ag3', [128, -64, 5], 'auto']] }, 'mine-unread': { mine: null },
  manual: { view: FULL }, 'manual-agent-key': { view: { ...FULL, delegation: on } }, 'auto-model': { view: { ...FULL, mode: 'auto', driver: { state: 'model' }, delegation: on } }, 'auto-no-key': { view: { ...FULL, mode: 'auto', driver: { state: 'waiting' } } }, 'auto-autopilot': { view: { ...FULL, mode: 'auto', driver: { state: 'autopilot', cause: 'DailyLimitReached' }, delegation: on } },
  held: { view: { ...FULL, delegation: { citizen: true, delegated: false, session: OTHER, expiry: 1, now: 2 } } }, 'held-auto': { view: { ...FULL, mode: 'auto', delegation: { citizen: true, delegated: false, session: OTHER, expiry: 2, now: 1 } } }, unchecked: { view: { ...FULL, delegation: null } },
  fresh: { view: { ...FULL, balance: {}, withdrawals: [], history: [], quota: null, delegation: { citizen: true, delegated: false, session: ZERO } } },
};
const agentsOf = w => (w.view ? [['ag1', w.view.village, w.view.mode]] : w.mine ?? []).map(([agentId, village, mode]) => ({ agentId, village, mode }));
const START = (world, w) => `import { mountAgentPage } from '/frontier/fagent.mjs';
import { setRelay } from '/frontier/fchainio.mjs';
setRelay(location.origin + '/gw');
const apps = ${JSON.stringify([{ name: 'Phantom', why: null }, { name: 'Solflare', why: 'does not sign for solana:localnet' }, { name: 'A Browser Extension With A Long Name', why: 'no legacy transactions' }])};
const wallet = { chainOf: c => c, list: () => apps, connect: async () => {}, enableDevWallet: async () => { apps.unshift({ name: 'dev', dev: true, why: null }); }, connected: () => ({ address: '${OWNER}' }) };
const herald = { season: async () => (${w.season === false} ? { ok: false, code: 'HTTP502' } : { ok: true, season: null, record: { programId: '7sFcyZJVFYk1JZwkXUFWqgh92xL4Zdf1JRrwwGfnRG2c', cluster: 'localnet', season: '41', latestUnix: 1790000000 } }), pin() {} };
const prize = { loadPrize: async () => ({ ok: true, pool: { wallet: { balance: '987654321' } } }) };
await mountAgentPage({ root: document.getElementById('agent-root'), wallet, fsession: { restore: async () => null }, herald, prize });
document.body.dataset.ready = '${world}';`;

async function serve(ctx, world) {
  const w = WORLDS[world], sent = [];
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url()), json = (v, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
    if (u.origin !== BASE || r.request().method() !== 'GET') { sent.push(`${r.request().method()} ${u}`); return r.abort(); }
    if (u.pathname === '/gw/f/agent/terms') return w.terms === false ? json({ ok: false, code: 'NotFound' }, 404) : json({ ok: true });
    if (u.pathname === '/gw/f/agent/by-owner') return w.mine === null ? json({ ok: false, code: 'HTTP502', error: 'x' }, 502) : json({ ok: true, agents: agentsOf(w) });
    if (u.pathname === '/gw/f/agent/fate') return json({ ok: true, state: u.searchParams.get('key') });
    if (u.pathname === '/gw/f/agent') return w.view && !ctx.dead ? json(w.view) : json({ ok: false, code: 'HTTP502', error: 'x' }, 502);
    if (u.pathname === '/frontier/agent-page.mjs') return r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: START(world, w) });
    if (u.pathname.includes('..')) return json({}, 404);
    const body = await readFile(process.env.CSS_FILE && u.pathname === '/frontier/agent.css' ? process.env.CSS_FILE : WEB + u.pathname.slice(1)).catch(() => null);
    return body ? r.fulfill({ contentType: { html: 'text/html; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json' }[u.pathname.split('.').pop()] ?? 'application/octet-stream', headers: { 'content-security-policy': CSP }, body }) : json({}, 404);
  });
  return sent;
}
/** The token cards (shown once after an agent is made, which needs a signature): the page's own markup, above the cards. */
async function putToken(asking) {
  const [{ renderCapability }, { setHtml }] = await Promise.all([import('/frontier/fagent.mjs'), import('/util.mjs')]);
  const box = document.createElement('div'); setHtml(box, renderCapability({ token: `wagt_${'0123456789abcdefABCDEF'.repeat(4)}` }, { asking, view: { senderCapabilities: { ai: 1, mcp: 1 } } }));
  document.getElementById('agent-root').prepend(box);
}

// ------------------------------------------------------------------ what is wrong with the page
// (`wide`: the screen's width; a phone's innerWidth grows with a page that is too wide)
function measure([min, ja, wide]) {
  const root = document.body, out = [], broken = [], say = s => String(s).replace(/\s+/g, ' ').trim().slice(0, 60), doc = document.documentElement;
  const nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility()) nodes.push(n);
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (doc.lang !== (ja ? 'ja' : 'en')) out.push(`the page says its language is ${doc.lang}`);
  if (doc.scrollWidth > wide) out.push(`the page is wider than the screen: ${doc.scrollWidth}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n])).sort((a, b) => a[0].top - b[0].top);
  for (const [r, n] of words) {
    if (r.left < -.5 || r.right > wide + .5) out.push(`off the screen: ${say(n.data)}`);
    const box = n.parentElement.closest('.btn, .chip, .agent-chip, td, th, .agent-note, .agent-warn, .agent-driver, .agent-card, .agent-top')?.getBoundingClientRect();
    // (the empty half of a closing 「）」 or 「。」 may hang over the edge)
    const hang = /[）」。、]\s*$/.test(n.data) ? parseFloat(getComputedStyle(n.parentElement).fontSize) / 2 : 0;
    if (box && (r.left < box.left - .5 || r.right > box.right + .5 + hang || r.top < box.top - 3 || r.bottom > box.bottom + 3)) out.push(`out of its box: ${say(n.data)}`);
  }
  words.forEach(([a, n], i) => { for (let j = i + 1; j < words.length && words[j][0].top < a.bottom - 6; j++) { const [b, m] = words[j]; if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); } });
  const rgba = s => { const [r, g, b, a = 1] = s.match(/[\d.]+/g).map(Number); return [r, g, b, a]; }, lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }, over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3])).concat(1);
  const behind = e => { const on = []; for (; e; e = e.parentElement) { const b = rgba(getComputedStyle(e).backgroundColor); if (b[3] > .99) return on.reduceRight((x, l) => over(l, x), b); if (b[3] > 0) on.push(b); } return [255, 255, 255, 1]; };
  // (a key that cannot be pressed is not counted: the reason beside it is)
  for (const n of nodes) { if (n.parentElement.closest('[disabled]')) continue; const u = behind(n.parentElement), f = over(rgba(getComputedStyle(n.parentElement).color), u), [x, y] = [lum(f), lum(u)].sort((p, q) => q - p), k = (x + .05) / (y + .05); if (k < 4.5) out.push(`faint ${k.toFixed(1)}: ${say(n.data)}`); }
  // a key by what a finger may press: a box to tick by its label
  const keys = [...root.querySelectorAll('button, a, input')].map(e => (e.type === 'checkbox' ? e.closest('label') : e));
  for (const k of keys) { const r = k.getBoundingClientRect(); if (r.height < min - .5 || r.width < min - .5) out.push(`small key: ${k.tagName.toLowerCase()} ${say(k.name || k.textContent)} ${Math.round(r.width)}x${Math.round(r.height)}`); if (k.scrollWidth > k.clientWidth + 1 && k.tagName === 'INPUT') out.push(`cut: ${k.name} ${k.value}`); if (min === 44 && k.tagName === 'INPUT' && parseFloat(getComputedStyle(k).fontSize) < 16) out.push(`a phone zooms in on: ${k.name} ${getComputedStyle(k).fontSize}`); }
  keys.forEach((a, i) => { for (const b of keys.slice(i + 1)) { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(), x = Math.min(p.right, q.right) - Math.max(p.left, q.left), y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (x > 0 && y > -4 && min === 44) out.push(`key against key: ${say(a.name || a.textContent)} / ${say(b.name || b.textContent)} ${Math.round(-y)}`); else if (x > 1 && y > 1) out.push(`key over key: ${say(a.textContent)} / ${say(b.textContent)}`); } });
  if (ja) for (const n of nodes) for (const s of new Intl.Segmenter('ja', { granularity: 'word' }).segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !/[\w%]/.test(s.segment) && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // (an English word or a code is not cut in two either; the token, one long run, is)
  for (const n of nodes) if (!n.parentElement.closest('.agent-token')) for (const m of n.data.matchAll(/[A-Za-z]{2,}/g)) if (new Set(rects(n, m.index, m.index + m[0].length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${m[0]} in ${say(n.data)}`);
  // every line and key can be brought into sight, with nothing over it
  for (const e of root.querySelectorAll('p, li, button, a, h3, input, td, .agent-chip')) {
    e.scrollIntoView({ block: 'center' }); const q = e.getClientRects()[0]; if (!q || q.width < 2 || q.height < 8 || q.height > innerHeight / 2) continue;
    for (const y of [q.top + 3, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!at || (!e.contains(at) && !at.contains(e))) out.push(`under ${at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  scrollTo(0, 0);
  return { found: [...new Set(out)], broken: [...new Set(broken)], height: doc.scrollHeight };
}

describe('the agent page', { concurrency: 6 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 18]]) for (const lang of ['ja', 'en']) for (const world of Object.keys(WORLDS)) {
  test(`${name}, ${lang}, ${world}: every word can be read and every key pressed`, async () => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(min === 44 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      const w = WORLDS[world], sent = await serve(ctx, world), page = await ctx.newPage(), errors = [], found = [], broken = []; page.on('pageerror', e => errors.push(String(e)));
      const look = async state => {
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}.png`, fullPage: true });
        const m = await page.evaluate(measure, [min, lang === 'ja', width]); found.push(...m.found.map(x => `${state}: ${x}`)); broken.push(...m.broken.map(x => `${state}: ${x}`));
      };
      await page.goto(`${BASE}/frontier/agent.html`); await page.locator(`body[data-ready="${world}"]`).waitFor();
      if (!['off', 'unread', 'apps'].includes(world)) {
        await page.locator('[data-act="connect"][data-key="dev"]').click();
        await page.locator(w.view ? '[aria-labelledby="hist-title"]' : '[data-form="create"]').waitFor();
        if (w.view?.history.length) await page.waitForFunction(n => document.querySelectorAll('[data-key^="send:"]').length === n, FATES.length);
      }
      await look(world);
      if (world === 'none') { await page.locator('[data-form="create"] input[name="village"]').fill('3,0'); await page.locator('[data-form="create"] button').click(); await page.locator('.agent-note.tone-bad').waitFor(); await look('refused'); }
      if (world === 'manual') for (const asking of [false, true]) { await page.evaluate(putToken, asking); await look(asking ? 'token-ask' : 'token'); }
      if (world === 'fresh') { ctx.dead = true; await page.locator('[data-read="stale"]').waitFor({ timeout: 15_000 }); await look('stale'); }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${world}.json`, JSON.stringify({ found, broken, errors, sent }, null, 1));
      assert.deepEqual({ found, broken, errors, sent }, { found: [], broken: [], errors: [], sent: [] });
    } finally { await ctx.close(); }
  });
} });
