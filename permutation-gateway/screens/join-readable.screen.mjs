// The join screen is readable (p3-join-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), a visitor choosing a nation, then a resident
// waiting for the first village. Every state of screens/join.mjs that this file names is put in the page's own store and
// drawn by the page's own screen. Measured in the browser at 390 x 844 and 1440 x 900 in both languages: nothing is cut,
// runs out of the sheet or lies over other words, no Japanese word is broken over two lines, the words stand out from what
// is painted behind them (4.5 : 1), every key is large enough, and every line and key can be brought clear of the bars.
// And in seven sizes of window: when the start can be pressed, the line that says "far from everybody" is in sight; so are the
// words of a draw that was lost and the button that asks again, the moment it is lost, also where a phone's sheet lay low.
// And on a phone held sideways the start is in sight the moment the card opens.
// Muted; nothing is sent. Not drawn here: the entry-fee card (screens/prize.mjs) and the provisional village
// (renderProvisional: the drawer opens the village itself once land is held).
//   PORT=<first of four ports> (default: any free ones)   SHOTS=<directory>   CSS_FILE=<people/leaders.css to try instead>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import { citizenValues, encode } from './world.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, PORT = Number(process.env.PORT ?? 0);
const STAGES = ['none', 'joined', 'ticket', 'lost'], srv = {}, port = {};
/** (launch-lane3, 2026-12-27) `lost`: a record whose request for a first village ended without one: the chain keeps the places it named, and its deposit. */
const lost = v => me => ({ ...me, citizen: { ...me.citizen, bytes_b64: Buffer.from(encode('Citizen', { ...citizenValues(v, 'joined'), ticketSites: [{ p: -128, q: 64, site: 3 }, { p: -128, q: 64, site: 5 }], ticketEscrow: 10_000_000n })).toString('base64') } });
let browser;
before(async () => {
  for (const [i, s] of STAGES.entries()) { srv[s] = await startServer({ port: PORT ? PORT + i : 0, keyless: true }); srv[s].stage(s === 'lost' ? 'joined' : s); if (s === 'lost') srv[s].meWith(lost(srv[s].viewer)); port[s] = Number(new URL(srv[s].url).port); }
  browser = await chromium.launch(muted(NK.launchOptions(...Object.values(port)))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await Promise.all(Object.values(srv).map(s => s.close())); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

const STATES = {
  none: ['choose', 'pick-0', 'pick-1', 'pick-2', 'pick-3', 'pick-4', 'pick-5', 'ai', 'closed', 'early', 'busy', 'loading', 'refused', 'dropped', 'full', 'full-devnet', 'far', 'far-guest', 'far-demo', 'invite', 'no-app', 'apps', 'guest', 'guest-key', 'guest-closed', 'demo', 'demo-old', 'demo-browser', 'nft'],
  joined: ['searching', 'sent', 'waiting', 'room', 'failed', 'nofree', 'lost', 'full-joined', 'own', 'own-time', 'placing', 'placing-far', 'placing-ticket', 'placing-error', 'granted', 'key', 'key-other', 'key-app', 'key-none'],
  ticket: ['ticket', 'ticket-taken', 'ticket-devnet'],
  lost: ['draw-wallet', 'draw-wallet-full', 'draw-wallet-time', 'draw-full', 'draw-lost', 'draw-asking', 'draw-refused', 'draw-used'],
};
/** What only that state shows: it was drawn, and still is after the measuring. */
const SHOWS = { ai: '.nc-ai', closed: '.nc-early', early: '.nc-early', busy: '[data-own-wait]', loading: '[data-homes]', refused: '.notice.error', dropped: '[data-home-dropped]', full: '[data-home-fallback="nation"]', 'full-devnet': '.nation-confirm:has(.nc-guest-hi) [data-home-far="none"]', far: '[data-home-far]', 'far-guest': '.nation-confirm:has(.nc-guest) [data-home-far]', 'far-demo': '.nation-confirm:has(.nc-guest-hi) [data-home-far]', invite: '.nc-invite', 'no-app': '.wallet-get', apps: '.nc-wallet li', guest: '.nc-guest', 'guest-key': '.nc-guest .nc-wallet', 'guest-closed': '.nc-guest-alt', demo: '.nc-deadline', 'demo-old': '[data-demo-restore]', 'demo-browser': '[data-demo-crypto]', nft: '#join-nft',
  searching: '.wait-state', sent: '.wait-state', waiting: '.wait-acts', room: '.wait-state', failed: '.wait-stuck', nofree: '.wait-stuck', lost: '.wait-card > .callout', 'full-joined': '.wait-card > .notice.error ~ .actions [data-act="home-confirm"]', placing: '[data-act="home-confirm"]', own: '.wait-card:not([aria-busy="true"]) > p:not([class]) ~ .actions [data-act="home-confirm"]', 'own-time': '.wait-card:not([aria-busy="true"]) > p:not([class]) ~ .actions [data-act="home-confirm"]', 'placing-far': '[data-home-far]', 'placing-ticket': '[data-own-wait="ticket"]', 'placing-error': '[data-own-retry]', granted: '.home-supplies', 'draw-wallet': '.wait-card:not([aria-busy="true"]) > p:not([class])', 'draw-wallet-time': '.wait-card:not([aria-busy="true"]) > p:not([class])', 'draw-wallet-full': '.wait-card > .notice.error ~ p:not([class])', 'draw-full': '.wait-card > .notice.error ~ p:not([class])', 'draw-lost': '.wait-card:not([aria-busy="true"]) > p:not([class])', 'draw-asking': '.wait-card[aria-busy="true"] > .home-status', 'draw-refused': '.wait-card > .notice.error ~ .actions [data-act="home-confirm"]', 'draw-used': '.wait-card > .actions [data-act="practice-open"]', key: '#join-key', 'key-other': '[data-key-held]', 'key-app': '[data-agent-link]', 'key-none': '#join-wallet', ticket: '.site-rows', 'ticket-taken': '.site-rows .done', 'ticket-devnet': '.site-rows' };
/** One state of the screen, in the page's own store. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  const fields = ['wallet', 'walletList', 'season', 'joinDraft', 'homeChoice', 'homeDropped', 'homeGrant', 'homeConfirmWait', 'localPlay', 'sample', 'arrival', 'sponsor', 'guestWallet', 'devnetPlay', 'inviteRequired', 'nfts', 'clock', 'autoTicket', 'landRec', 'session', 'sessionProblem', 'land', 'citizen', 'delegation', 'inFlight'];
  const keep = globalThis.__keep ??= Object.fromEntries(fields.map(k => [k, FS[k]]));
  Object.assign(FS, keep);
  const v2 = () => { FS.season = { ...FS.season, programVersion: 2 }; }, pick = f => { FS.joinDraft = { ...(FS.joinDraft ?? {}), faction: f }; };
  const f = /^pick-(\d)$/.exec(state); if (f) pick(Number(f[1]));
  const apps = [{ name: 'Phantom', why: null }, { name: 'Solflare', why: 'Solana localnet ' }, { name: 'Backpack', why: null }];
  const guest = (o = {}) => { FS.wallet = null; FS.walletList = o.apps ?? []; FS.arrival = o.direct ? null : { from: 'demo', nation: 3 }; FS.devnetPlay = { sponsoredVillage: true }; FS.sponsor = o.sponsor ?? { open: true }; FS.guestWallet = !!o.shown; pick(3); };
  const now = FS.chain.now(), key = 'So11111111111111111111111111111111111111112';
  if (FS.citizen) { FS.session = { publicKey: key }; FS.sessionProblem = null; FS.delegation = null; FS.homeChoice = null; }
  if (['searching', 'sent', 'waiting', 'room', 'failed', 'nofree', 'lost'].includes(state)) FS.season = { ...FS.season, programVersion: 1 };
  if (state === 'choose') FS.joinDraft = null;
  if (state === 'ai') { FS.localPlay = { aiNations: [0, 1, 2, 3, 4, 5], aiNear: true }; pick(5); }
  if (state === 'closed') { FS.season = { ...FS.season, joinCloseBell: 5 }; pick(1); }
  if (state === 'early') { v2(); FS.clock = { ...FS.clock, genesisTs: now + 700 }; pick(2); }
  if (state === 'busy') { v2(); pick(3); FS.homeChoice = { busy: true, ownWait: { what: 'join', secs: 48 } }; }
  if (state === 'loading') { v2(); pick(4); FS.homeChoice = { loading: true, loadingAt: 1 }; }
  if (state === 'refused') { v2(); pick(5); FS.homeChoice = { error: { code: 'HeraldUnreachable' } }; }
  if (state === 'dropped') { v2(); pick(5); FS.homeDropped = { why: 'unread' }; }
  if (state === 'full') { v2(); pick(1); FS.homeChoice = { faction: 1, error: { code: 'NoFreeHome' } }; }
  // (the first village would stand far from everybody: home.mjs homeFar)
  if (state.startsWith('far') || state === 'placing-far') {
    const f = state === 'placing-far' ? FS.citizen.faction : state === 'far' ? 1 : 3, h = { p: -67, q: -61, site: 2, tile: 10, faction: f, gen: 0 };
    v2(); if (state === 'far') pick(1); else if (!FS.citizen) guest({ direct: state === 'far-guest' }); FS.homeChoice = { faction: f, selected: h, candidates: [h], far: true };
    // (with the sentences that come after the first load: this line's, and the guest's own under the start)
    const [{ againTexts }, { loadAgainTexts }, { keepNotes, loadKeepNotes }] = await Promise.all(['fagain', 'fagain-load', 'fkeepvillage'].map(m => import(`/frontier/${m}.mjs`)));
    loadAgainTexts(() => {}); loadKeepNotes(() => {}); for (let i = 0; i < 100 && !(againTexts.farHome && keepNotes.html); i++) await new Promise(ok => setTimeout(ok, 50));
  }
  // (a first village asked for and not given, or a nation without a free place, where each request is a press: fagain-text.mjs. How many
  //  requests are paid for is a gateway's to say, which is not here; that they are used up the page keeps until it is loaded again: that
  //  state stands last)
  if (/^(draw|own)/.test(state) || ['full-devnet', 'full-joined', 'ticket-devnet'].includes(state)) {
    const [{ againTexts }, { loadAgainTexts }] = await Promise.all(['fagain', 'fagain-load'].map(m => import(`/frontier/${m}.mjs`)));
    loadAgainTexts(() => {}); for (let i = 0; i < 100 && !againTexts.drawLost; i++) await new Promise(ok => setTimeout(ok, 50));
    const own = /^(own|draw-wallet)/.test(state), at = Math.floor(Date.now() / 1000) + 7_200;   // (the next press is their own wallet's to pay, `-time`: until the operator's day begins again)
    v2(); againTexts.pays = () => (own ? null : {}); if (!FS.citizen) guest(); FS.session = null;   // (such a world has no in-game key)
    FS.devnetPlay = { sponsoredVillage: true, ...(/^draw-(?!wallet)/.test(state) ? { villageTries: 3 } : {}) };   // (a gateway that names no number: a player's own wallet pays for the next one)
    if (own) { const no = { code: 'SponsorVillageDailyCount', ...(state.endsWith('time') ? { retryAt: at } : {}) }; await againTexts.goOn(no, { ...FS, notice: { ok: false, ...no } }, {}); }
    if (state.startsWith('draw')) againTexts.meRead(FS, { citizen: FS.citizen, record: {} }, 'ticket');
    const used = { code: 'SponsorVillageUsed', guest: true }; if (state === 'draw-used') await againTexts.goOn(used, { ...FS, notice: { ok: false, ...used, tries: 3 } }, {});
    // (`loadedBell`: the places were read in this turn. Without it the page reads them once more, controller.mjs refreshHomes, and takes the refusal off the card again: whether it had done so when the card was measured was chance)
    FS.homeChoice = { faction: FS.citizen?.faction ?? 3, candidates: [], loadedBell: FS.nowBell, ...{ 'draw-asking': { busy: true, pending: 'checking' }, 'draw-refused': { error: { code: 'SponsorVillageIpLimit', guest: true, retryAt: at } }, 'draw-used': { error: used } }[state] };
    if (state.includes('full')) FS.homeChoice = { ...FS.homeChoice, error: { code: 'NoFreeHome', text: againTexts.noPlace(FS) } };   // (as controller.mjs refreshHomes writes it)
  }
  if (state === 'invite') { FS.inviteRequired = true; pick(0); }
  if (state === 'no-app') { FS.wallet = null; FS.walletList = []; pick(0); }
  if (state === 'apps') { FS.wallet = null; FS.walletList = apps; pick(0); }
  if (state === 'guest') guest(); if (state === 'guest-key') guest({ apps, shown: true }); if (state === 'guest-closed') guest({ apps, sponsor: { open: false, code: 'SponsorCapReached' } });
  if (state.startsWith('demo')) { FS.sample = { demo: { war: false, crypto: state === 'demo-browser' ? 'NoEd25519' : 'ok', save: { on: true, restore: state === 'demo-old' ? 'old' : null } } }; pick(2); }
  if (state === 'nft') { FS.nfts = { residents: [{ asset: key, generation: 1, joined: true }, { asset: key, generation: 1, joined: false }, { asset: key }] }; pick(0); }
  if (['searching', 'sent', 'waiting', 'room', 'nofree'].includes(state)) FS.autoTicket = { state };
  if (state === 'waiting') FS.landRec = { ...(FS.landRec ?? {}), autoTryFailed: true };
  if (state === 'failed') FS.autoTicket = { state, code: 'HeraldUnreachable' };
  if (state === 'lost') { FS.autoTicket = { state: 'searching' }; FS.landRec = { landEnd: { why: 'displaced', bell: 38, refiled: false } }; }
  if (state.startsWith('placing')) v2();
  if (state === 'placing-ticket') { FS.localPlay = {}; FS.homeChoice = { pending: 'ticket', ticketBell: FS.nowBell - 3, ownWait: { what: 'ticket', secs: 60 } }; }
  if (state === 'placing-error') FS.homeChoice = { error: { code: 'HeraldUnreachable', retry: true, waited: 'home' } };
  if (state === 'granted') { v2(); FS.homeGrant = { p: 2, q: 0, site: 3, gen: 0, state: 2, stores: [300, 300, 200, 100, 0, 100].map(v => ({ value: v * 1000 })) }; }
  if (state === 'key-none') { FS.wallet = null; FS.walletList = apps; }
  if (state.startsWith('key')) { FS.session = null; FS.sessionProblem = state === 'key' ? null : 'SessionMismatch'; }
  if (state === 'key-other') FS.delegation = { foreign: true, agentKey: key, program: true };
  if (state === 'key-app') FS.delegation = { mode: 'auto', agentKey: key };
  if (state === 'ticket-taken') FS.land = { ...FS.land, ticket: { ...FS.land.ticket, next: 1 } };
  FS.tab = 'map'; FS.joinShut = false; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with everything in the sheet; keys under `min` px, words broken over two lines apart. */
function measure(min) {
  const box = document.getElementById('panel-body'), root = box, out = [], phone = innerWidth < 760, say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60);
  for (const d of root.querySelectorAll('details')) d.open = true;
  const B = phone ? box.getBoundingClientRect() : { left: 0, right: innerWidth };
  const hid = e => !!e.closest('.visually-hidden') || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const clipped = e => { for (let a = e; a && a !== root; a = a.parentElement) { const c = getComputedStyle(a); if (c.clip !== 'auto') return true; } return false; };
  const nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement) && !clipped(n.parentElement)) nodes.push(n);
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (phone && box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  // (a line held to the sheet's foot lies over what scrolls under it: compared within itself and within the rest)
  const foot = root.querySelector('.nation-confirm'), held = foot && getComputedStyle(foot).position === 'sticky' ? foot : null, side = n => !!held?.contains(n);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && side(n) === side(m) && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const [r, n] of words) for (let a = n.parentElement; a && a !== box; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') { const c = a.getBoundingClientRect(); if (r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - 3 || r.bottom > c.bottom + 3) out.push(`cut: ${say(n.data)}`); }
  // (a banner's words stand on the dark end of its field, below the bright strip its crest hangs over)
  // the words against what is painted behind them (a gradient counts by its worst stop; a key that cannot be pressed is not counted)
  const rgba = s => { const [r, g, b, a = 1] = s.match(/[\d.]+/g).map(Number); return [r, g, b, a]; }, lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3])).concat(1);
  const behind = e => { const on = []; for (; e; e = e.parentElement) { const c = getComputedStyle(e), g = [...c.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map(m => rgba(m[0])), solid = g.filter(x => x[3] > .8).slice(e.matches('.bn-field') ? -1 : 0), b = rgba(c.backgroundColor); const base = b[3] > .99 ? [b] : solid.length ? solid : null; if (base) return base.map(u => on.reduceRight((x, l) => over(l, x), over(u, [0, 0, 0, 1]))); if (b[3] > 0) on.push(b); } return null; };
  for (const n of nodes) { const e = n.parentElement; if (e.closest('[disabled]')) continue; const b = behind(e); if (!b) { out.push(`no ground under: ${say(n.data)}`); continue; } const f = rgba(getComputedStyle(e).color), low = Math.min(...b.map(u => { const [x, y] = [lum(over(f, u)), lum(u)].sort((p, q) => q - p); return (x + .05) / (y + .05); })); if (low < 4.5) out.push(`faint ${low.toFixed(1)}: ${say(n.data)}`); }
  // (the cloth of a banner is cut to its pennon: the words must stand above its notch)
  for (const n of nodes) for (const r of rects(n)) { const c = n.parentElement.closest('.bn-cloth')?.getBoundingClientRect(); if (c && (r.left < c.left || r.right > c.right || r.bottom > c.bottom - 8)) out.push(`past the cloth: ${say(n.data)}`); }
  const keys = [...root.querySelectorAll('button, a, input, summary')].filter(e => !hid(e) && e.getBoundingClientRect().width);
  for (const k of keys) { const r = k.getBoundingClientRect(); if (r.height < min - .5 || r.width < min - .5) out.push(`small key: ${say(k.textContent) || k.name} ${Math.round(r.width)}x${Math.round(r.height)}`); }
  keys.forEach((a, i) => { for (const b of keys.slice(i + 1)) if (side(a) === side(b)) { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) out.push(`key over key: ${say(a.textContent)} / ${say(b.textContent)}`); } });
  const broken = [];
  if (document.documentElement.lang === 'ja') for (const n of nodes) for (const s of new Intl.Segmenter('ja', { granularity: 'word' }).segment(n.data)) if (s.isWordLike && s.segment.length > 1 && s.segment !== 'もう一度' && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // every line and key can be brought on top
  for (const e of [...root.querySelectorAll('p, li > button, button, a, dt, dd, summary, h3')].filter(x => !hid(x) && !clipped(x) && x.getBoundingClientRect().width)) {
    e.scrollIntoView({ block: 'center' });
    // (a banner by its words: the crest and the lift of the one below may lie over its pennon's foot)
    const q = (e.querySelector('.bn-field > :last-child') ?? e).getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className?.baseVal || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  box.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: root.innerText };
}

describe('the join screen', { concurrency: 6 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) for (const stage of STAGES) {
  test(`${name}, ${lang}, ${stage}: every state of the join screen can be read, every key pressed`, async () => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv[stage].viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.CSS_FILE) await page.route('**/people/leaders.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
      await page.goto(`${NK.pageBase(port[stage])}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);

      for (const state of STATES[stage]) {
        // (the page reads its records again on its own time and may draw them over the state: put again until it stands)
        const shows = `#panel-body ${SHOWS[state] ?? '.nation-confirm'}`; let m;
        for (let i = 0; i < 5; i++) {
          await page.evaluate(put, state); await page.waitForTimeout(120);
          if (!await page.locator(shows).count()) continue;
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}.png` });
          const seen = await page.evaluate(measure, min);
          if (await page.locator(shows).count()) { m = seen; break; }
        }
        assert.ok(m, `${state} was drawn: ${await page.locator('#panel-body').innerText()}`); log[state] = m;
        found.push(...m.out.map(x => `${state}: ${x}`)); broken.push(...m.broken.map(x => `${state}: ${x}`));
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${stage}.json`, JSON.stringify(log, null, 1));
      assert.deepEqual({ found, broken, errors }, { found: [], broken: [], errors: [] });
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });

/** The sheet scrolled no further than it takes to press the start (`still`: as it stands): how many of the lines of text of `what` are in sight, of how many. null: the page drew something else meanwhile. */
function sight([what, still]) {
  const lines = what.map(x => document.querySelector(`#panel-body ${x}`)), go = document.querySelector('#panel-body :is([data-stable="join-go"], .wait-card > .actions > .btn.primary)');
  if (!go || lines.includes(null)) return null;
  const on = (e, x, y) => { const at = document.elementFromPoint(x, y); return !!at && e.contains(at); };
  const pressed = () => { const r = go.getBoundingClientRect(); return on(go, (r.left + r.right) / 2, (r.top + r.bottom) / 2); };
  let box = go.parentElement; while (box !== document.body && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  const most = box === document.body ? 0 : box.scrollHeight - box.clientHeight; let down = 0; if (most && !still) box.scrollTop = 0;
  while (!still && !pressed() && down < most) box.scrollTop = down += 4;
  const rows = lines.flatMap(e => { const words = document.createRange(); words.selectNodeContents(e); return [...words.getClientRects()].filter(r => r.width > 1).map(r => [e, r]); });
  return { start: pressed(), rows: rows.length, seen: rows.filter(([e, r]) => [r.top + 3, r.bottom - 3].every(y => on(e, r.left + 4, y) && on(e, r.right - 4, y))).length, at: [box.id, box.scrollTop], sheet: document.getElementById('panel').dataset.sheet ?? null };
}
// (launch-lane3, 2026-12-27) A phone, the same under the browser's own bars, a small one so, two held sideways, a tablet, a desktop.
const SIZES = [[390, 844], [390, 664], [375, 553], [667, 375], [844, 390], [768, 1024], [1440, 900]];
describe('a first village far from everybody, a nation without land for one, or that it costs the player\'s own wallet, is said where the start is', { concurrency: 6 }, () => { for (const [width, height] of SIZES) for (const lang of ['ja', 'en']) {
  test(`${width} x ${height}, ${lang}: whoever can press the start sees the whole line`, async () => {
    const phone = Math.min(width, height) < 600, out = {};
    for (const [stage, states] of [['none', ['far', 'far-guest', 'far-demo', 'full-devnet']], ['joined', ['placing-far', 'own-time']]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
      try {
        await NK.prepare(ctx, srv[stage].viewer, { lang }); await ctx.addInitScript(quiet); const page = await ctx.newPage(); await page.goto(`${NK.pageBase(port[stage])}/frontier/index.html`);
        await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 }); await page.waitForTimeout(1500);
        for (const state of states) for (let i = 0; i < 8 && !out[state]; i++) { await page.evaluate(put, state); await page.waitForTimeout(120); if (await page.locator(`#panel-body ${SHOWS[state]}`).count()) out[state] = await page.evaluate(sight, [[state === 'own-time' ? '.wait-card > p:not([class])' : '[data-home-far]']]) ?? undefined; }
        await NK.assertKeyless(ctx, assert);
      } finally { await ctx.close(); }
    }
    assert.deepEqual(Object.keys(out), ['far', 'far-guest', 'far-demo', 'full-devnet', 'placing-far', 'own-time']);
    for (const [state, s] of Object.entries(out)) assert.ok(s.start && s.rows > 0 && s.seen === s.rows, `${state}: ${JSON.stringify(s)}`);
  });
} });
// (launch-lane7, 2026-12-29) A phone held sideways, also with its browser's bars (844 x 340 is the 844 x 390 one in Safari): the whole start is in
// sight the moment the card opens, with the six names and the chosen nation's line. Before, it lay under the edge on every one of 760 px and
// wider (at 844 x 390 by 64 px, for a visitor from the demo by 104) and nothing hinted at it. `guest` comes from the demo: the longest card.
const SIDE = [[640, 304], [667, 331], [667, 375], [740, 360], [800, 304], [812, 331], [844, 340], [844, 390], [932, 430]];
function opened() {
  const go = document.querySelector('#panel-body [data-stable="join-go"]'), says = document.querySelector('#panel-body .nc-item.nc-def .nc-name'), on = (e, x, y) => { const at = document.elementFromPoint(x, y); return !!at && e.contains(at); };
  const mid = (e, w = e) => { const r = w.getBoundingClientRect(); return on(e, (r.left + r.right) / 2, (r.top + r.bottom) / 2); }, r = go?.getBoundingClientRect();
  return go && { act: go.dataset.act ?? null, start: mid(go) && [r.left + 8, r.right - 8].every(x => [r.top + 5, r.bottom - 5].every(y => on(go, x, y))), names: [...document.querySelectorAll('#panel-body .banner-pick')].filter(b => mid(b, b.querySelector('.bn-name'))).length, said: mid(says) };
}
describe('sideways the start is in sight when the card opens', { concurrency: 2 }, () => { for (const lang of ['ja', 'en']) test(`${lang}: ${SIDE.map(x => x.join(' x ')).join(', ')}`, async () => {
  const out = {}, ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.none.viewer, { lang }); await ctx.addInitScript(quiet); const page = await ctx.newPage(); await page.goto(`${NK.pageBase(port.none)}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 }); await page.waitForTimeout(1500);
    for (const [width, height] of SIDE) { await page.setViewportSize({ width, height }); await page.waitForTimeout(300);
      for (const [state, act] of [['guest', 'guest-join'], ['pick-1', 'join'], ['choose', 'join']]) { let s = null; for (let i = 0; i < 8 && s?.act !== act; i++) { await page.evaluate(put, state); await page.waitForTimeout(120); s = await page.evaluate(opened); } out[`${width}x${height} ${state}`] = s; } }
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
  assert.deepEqual(Object.entries(out).filter(([, s]) => !(s?.start && s.names === 6 && s.said)), []);
}); });
// (launch-lane3, 2026-12-27) And who asked for a first village and got none knows at that moment what happened and what to press.
// The words and the button in every size; the heading too, but for a small phone held sideways, whose sheet has room for the other two
// (after a refusal, with its time and its second key, and where the nation has no land now, for the words alone). After a refusal the heading is known.
// (2026-12-28) Where the next request costs the player's own wallet the card says so in a line more: on the smallest phone the heading gives way to it.
const TOLD = { 'draw-wallet': ['.wait-card > p:not([class])', '#join-sites'], 'draw-wallet-time': ['.wait-card > p:not([class])', '#join-sites'], 'draw-full': ['.wait-card > .notice.error'], 'draw-lost': ['.wait-card > p:not([class])', '#join-sites'], 'draw-refused': ['.wait-card > .notice.error'], 'draw-used': ['.wait-card > .notice.error'] };
describe('a draw that was lost is said where the next press is, the moment it is lost', { concurrency: 6 }, () => { for (const [width, height] of SIZES) for (const lang of ['ja', 'en']) {
  test(`${width} x ${height}, ${lang}: the words and the button are in sight without a touch, also from a sheet that lay low`, async () => {
    const phone = Math.min(width, height) < 600, short = height < 400 && width < 760, out = {}, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.lost.viewer, { lang }); await ctx.addInitScript(quiet); const page = await ctx.newPage(); await page.goto(`${NK.pageBase(port.lost)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 }); await page.waitForTimeout(1500);
      const panel = page.locator('#panel'), handle = panel.locator('[data-sheet-handle]'), low = async () => (await panel.getAttribute('data-sheet')) === 'peek';
      for (const state of Object.keys(TOLD)) for (let i = 0; i < 8 && !out[state]; i++) {
        await page.evaluate(put, state); await page.waitForTimeout(120); let was = null;
        if (await handle.isVisible()) { for (let j = 0; j < 12 && !await low(); j++) { await handle.tap(); await page.waitForTimeout(400); } was = await low(); }
        await page.evaluate(put, state); let s = null;
        for (let j = 0; j < 5 && !(s?.start && s.seen === s.rows); j++) { await page.waitForTimeout(600); if (await page.locator(`#panel-body ${SHOWS[state]}`).count()) s = await page.evaluate(sight, [TOLD[state].slice(0, short || (width === 375 && state.startsWith('draw-wallet')) ? 1 : 2), true]) ?? s; }
        if (s && was !== false) out[state] = { was, ...s };
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/sight-${width}x${height}-${lang}-${state}.png` });
      }
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
    if (SHOTS) await writeFile(`${SHOTS}/sight-${width}x${height}-${lang}.json`, JSON.stringify(out, null, 1));
    assert.deepEqual(Object.keys(out), Object.keys(TOLD));
    for (const [state, s] of Object.entries(out)) assert.ok((s.start || (short && ['draw-full', 'draw-refused'].includes(state))) && s.rows > 0 && s.seen === s.rows && (width >= 760 || s.was === true), `${state}: ${JSON.stringify(s)}`);
  });
} });
